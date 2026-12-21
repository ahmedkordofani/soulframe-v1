import test from "node:test";
import assert from "node:assert/strict";
import {
  getLocalizedAudioFindings,
  loadAudioHealthCheck,
} from "../src/analysis/audioAnalysis.js";

const rate = 44100;

function makeBuffer(...channels) {
  return {
    sampleRate: rate,
    length: channels[0].length,
    numberOfChannels: channels.length,
    getChannelData: (index) => channels[index],
  };
}

function signalWithFindings() {
  const channel = new Float32Array(rate).fill(0.2);
  channel[4410] = 1;
  channel.fill(0, 11025, 17640);
  return channel;
}

async function withDecoder(decode, run) {
  const oldFetch = globalThis.fetch;
  const oldWindow = globalThis.window;
  const hadWindow = Object.hasOwn(globalThis, "window");
  const calls = { fetch: 0, decode: 0, contexts: 0, playback: 0 };
  try {
    globalThis.fetch = async () => {
      calls.fetch++;
      return { arrayBuffer: async () => new ArrayBuffer(16) };
    };
    globalThis.window = {
      OfflineAudioContext: class {
        constructor(channels, length, sampleRate) {
          assert.deepEqual([channels, length, sampleRate], [1, 1, rate]);
          calls.contexts++;
        }
        async decodeAudioData() {
          calls.decode++;
          return decode();
        }
      },
      AudioContext: class {
        constructor() {
          calls.playback++;
          throw new Error("Playback context must not be created");
        }
      },
    };
    const results = [];
    const analyze = (signal) => loadAudioHealthCheck(
      "blob:synthetic-audio", (result) => results.push(result), signal,
    );
    await run({ results, calls, analyze });
    assert.equal(calls.playback, 0);
  } finally {
    globalThis.fetch = oldFetch;
    if (hadWindow) globalThis.window = oldWindow;
    else delete globalThis.window;
  }
}

test("one existing offline decode supplies both legacy measurements and exact localized evidence", async () => {
  const samples = signalWithFindings();
  const original = samples.slice();
  await withDecoder(() => makeBuffer(samples), async ({ results, calls, analyze }) => {
    await analyze();
    assert.deepEqual(calls, { fetch: 1, decode: 1, contexts: 1, playback: 0 });
    assert.equal(results.length, 2);
    assert.deepEqual(results[0], { status: "Analyzing audio..." });
    const analysis = results[1];
    assert.equal(analysis.status, "Ready");
    assert.equal(analysis.sampleRate, rate);
    assert.equal(analysis.peak, 1);
    assert.equal(analysis.clippingRisk, "High");
    const evidence = getLocalizedAudioFindings(analysis);
    assert.equal(evidence.status, "ready");
    assert.equal(evidence.totalFindings, 2);
    assert.deepEqual(evidence.findings.map(({ kind, startFrame, endFrameExclusive }) => (
      { kind, startFrame, endFrameExclusive }
    )), [
      { kind: "near-ceiling", startFrame: 4410, endFrameExclusive: 4411 },
      { kind: "internal-silence", startFrame: 11025, endFrameExclusive: 17640 },
    ]);
    assert.deepEqual(samples, original);
  });
});

test("localized evidence does not change the legacy enumerable or serialized analysis contract", async () => {
  await withDecoder(() => makeBuffer(signalWithFindings()), async ({ results, analyze }) => {
    await analyze();
    const analysis = results.at(-1);
    assert.deepEqual(Object.keys(analysis), [
      "status", "sampleRate", "sourceWav", "sourcePcm16Peak", "channels",
      "stereoBalance", "stereoCorrelation", "peak", "peakDb", "rms",
      "averageEnergyDb", "clippingRisk", "dynamics", "dynamicRange",
      "brightnessScore", "brightness", "zeroCrossingRate", "textureMovement",
      "textureStability",
    ]);
    assert.equal(Object.getOwnPropertySymbols(analysis).length, 0);
    assert.equal(getLocalizedAudioFindings({ ...analysis }), null);
    const text = JSON.stringify(analysis);
    assert.doesNotMatch(text, /near-ceiling|internal-silence|nextAction|localized|startFrame/);
    assert.equal(getLocalizedAudioFindings(JSON.parse(text)), null);
    assert.equal(getLocalizedAudioFindings(results[0]), null);
  });
});

test("original and revised analyses of different audio retain independent evidence", async () => {
  const original = signalWithFindings();
  const revised = new Float32Array(rate).fill(0.2);
  let index = 0;
  await withDecoder(() => makeBuffer(index++ === 0 ? original : revised), async ({ results, analyze }) => {
    await analyze();
    await analyze();
    const first = getLocalizedAudioFindings(results[1]);
    const second = getLocalizedAudioFindings(results[3]);
    assert.equal(first.totalFindings, 2);
    assert.equal(second.status, "ready");
    assert.equal(second.totalFindings, 0);
    assert.deepEqual(second.findings, []);
    assert.notEqual(first, second);
    assert.equal(getLocalizedAudioFindings(results[2]), null);
  });
});

test("silent recording retains its integrity status and has no applicable localized evidence", async () => {
  await withDecoder(() => makeBuffer(new Float32Array(rate)), async ({ results, analyze }) => {
    await analyze();
    const analysis = results.at(-1);
    assert.equal(analysis.status, "Silent recording");
    assert.deepEqual(getLocalizedAudioFindings(analysis), { status: "not-applicable" });
  });
});

test("screening-specific failure never appears as a clean scan or invalidates valid measurements", async () => {
  // Legacy measurement helpers accept finite array-like samples. The stricter scanner
  // requires Float32Array channel data, so this fixture exercises its independent failure.
  await withDecoder(() => makeBuffer([0.2, 1, -0.2]), async ({ results, analyze }) => {
    await analyze();
    const analysis = results.at(-1);
    assert.equal(analysis.status, "Ready");
    assert.equal(analysis.peak, 1);
    assert.deepEqual(getLocalizedAudioFindings(analysis), { status: "unavailable" });
  });
});

test("invalid legacy measurements fail closed without localized evidence", async () => {
  await withDecoder(() => makeBuffer(Float32Array.of(0.2, NaN)), async ({ results, analyze }) => {
    await analyze();
    assert.deepEqual(results.at(-1), { status: "Unavailable" });
    assert.equal(getLocalizedAudioFindings(results.at(-1)), null);
  });
});

test("abort during the localized scanner yield publishes no complete or partial result", async () => {
  const controller = new AbortController();
  let channelReads = 0;
  const samples = new Float32Array(rate * 8).fill(0.2);
  samples[4410] = 1;
  const decoded = makeBuffer(samples);
  decoded.getChannelData = () => {
    channelReads++;
    return samples;
  };
  await withDecoder(() => {
    setTimeout(() => controller.abort(), 0);
    return decoded;
  }, async ({ results, calls, analyze }) => {
    await analyze(controller.signal);
    assert.equal(calls.decode, 1);
    assert.equal(channelReads, 4); // Three legacy readers, then the scanner.
    assert.deepEqual(results, [{ status: "Analyzing audio..." }]);
    assert.equal(getLocalizedAudioFindings(results[0]), null);
  });
});

test("abort during decoding publishes no localized evidence", async () => {
  const controller = new AbortController();
  await withDecoder(() => {
    controller.abort();
    return makeBuffer(signalWithFindings());
  }, async ({ results, analyze }) => {
    await analyze(controller.signal);
    assert.deepEqual(results, [{ status: "Analyzing audio..." }]);
    assert.equal(getLocalizedAudioFindings(results[0]), null);
  });
});

test("aborting an old scan does not prevent a fresh analysis from publishing its own evidence", async () => {
  const controller = new AbortController();
  const oldSamples = new Float32Array(rate * 8).fill(0.2);
  oldSamples[4410] = 1;
  const newSamples = signalWithFindings();
  let decodeCount = 0;
  await withDecoder(() => {
    decodeCount++;
    if (decodeCount === 1) {
      setTimeout(() => controller.abort(), 0);
      return makeBuffer(oldSamples);
    }
    return makeBuffer(newSamples);
  }, async ({ results, analyze }) => {
    const oldRun = analyze(controller.signal);
    const newRun = analyze();
    await Promise.all([oldRun, newRun]);
    const completed = results.filter((result) => result.status === "Ready");
    assert.equal(completed.length, 1);
    assert.equal(getLocalizedAudioFindings(completed[0]).totalFindings, 2);
    assert.equal(getLocalizedAudioFindings(completed[0]).durationSeconds, 1);
  });
});

test("empty, legacy and demo analysis objects cannot retrieve live scan findings", () => {
  for (const value of [undefined, null, {}, "Ready", { status: "Ready", peak: 1 }]) {
    assert.equal(getLocalizedAudioFindings(value), null);
  }
});
