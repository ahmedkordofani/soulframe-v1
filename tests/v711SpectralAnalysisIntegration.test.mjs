import test from "node:test";
import assert from "node:assert/strict";
import {
  loadAudioHealthCheck,
  getLocalizedAudioFindings,
  getSpectralAudioFindings,
} from "../src/analysis/audioAnalysis.js";

const rate = 44100;
const tone = (hz, t, amplitude) => amplitude * Math.sin(2 * Math.PI * hz * t);
const bed = (t) => tone(213, t, 0.20) + tone(371, t, 0.12);
const render = (duration, fn) =>
  Float32Array.from({ length: Math.round(duration * rate) }, (_, i) => fn(i / rate));

function makeBuffer(...channels) {
  return {
    sampleRate: rate,
    length: channels[0].length,
    numberOfChannels: channels.length,
    getChannelData: (index) => channels[index],
  };
}

function mixedRecording(frequency = 3164.7) {
  const samples = render(2.5, (t) => bed(t) + (t >= 1.0 && t < 2.2 ? tone(frequency, t, 0.12) : 0));
  samples[4410] = 1;
  samples.fill(0, 13230, 22050);
  return samples;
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
          throw new Error("Unexpected playback context");
        }
      },
    };
    const results = [];
    const analyze = (signal, destination = results) => loadAudioHealthCheck(
      "blob:synthetic-spectral-audio", (value) => destination.push(value), signal,
    );
    await run({ results, calls, analyze });
    assert.equal(calls.playback, 0);
  } finally {
    globalThis.fetch = oldFetch;
    if (hadWindow) globalThis.window = oldWindow;
    else delete globalThis.window;
  }
}

function assertNoPrivateEvidence(value) {
  assert.equal(getLocalizedAudioFindings(value), null);
  assert.equal(getSpectralAudioFindings(value), null);
}

test("one offline decode supplies both independent private screens and the original measurements", async () => {
  const samples = mixedRecording();
  const original = samples.slice();
  await withDecoder(() => makeBuffer(samples), async ({ results, calls, analyze }) => {
    await analyze();
    assert.deepEqual(calls, { fetch: 1, decode: 1, contexts: 1, playback: 0 });
    assert.equal(results.length, 2);
    assert.deepEqual(results[0], { status: "Analyzing audio..." });
    assertNoPrivateEvidence(results[0]);
    const analysis = results[1];
    assert.equal(analysis.status, "Ready");
    assert.equal(analysis.peak, 1);
    assert.equal(analysis.sampleRate, rate);
    const localized = getLocalizedAudioFindings(analysis);
    assert.equal(localized.status, "ready");
    assert.equal(localized.totalFindings, 2);
    assert.deepEqual(localized.findings.map((finding) => finding.kind), ["near-ceiling", "internal-silence"]);
    const spectral = getSpectralAudioFindings(analysis);
    assert.equal(spectral.status, "ready");
    assert.equal(spectral.totalFindings, 1);
    const [finding] = spectral.findings;
    assert.ok(Math.abs(finding.evidence.estimatedFrequencyHz - 3164.7) < 2);
    assert.ok(Math.abs(finding.startSeconds - 1) < 0.12);
    assert.ok(Math.abs(finding.endSeconds - 2.2) < 0.12);
    assert.deepEqual(samples, original);
  });
});

test("spectral evidence does not change enumerable keys, symbols or serialized legacy output", async () => {
  await withDecoder(() => makeBuffer(mixedRecording()), async ({ results, analyze }) => {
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
    const text = JSON.stringify(analysis);
    assert.doesNotMatch(text, /persistent-narrowband-tone|spectralFindings|estimatedFrequencyHz|near-ceiling|nextAction/);
    assertNoPrivateEvidence(JSON.parse(text));
    assertNoPrivateEvidence({ ...analysis });
    assertNoPrivateEvidence(results[0]);
  });
});

test("two recording identities retain distinct spectral findings without cross-recording reuse", async () => {
  const recordings = [mixedRecording(3164.7), mixedRecording(2579.4), render(2.5, bed)];
  let index = 0;
  await withDecoder(() => makeBuffer(recordings[index++]), async ({ results, analyze }) => {
    await analyze();
    await analyze();
    await analyze();
    const first = getSpectralAudioFindings(results[1]);
    const second = getSpectralAudioFindings(results[3]);
    const third = getSpectralAudioFindings(results[5]);
    assert.notEqual(first, second);
    assert.ok(Math.abs(first.findings[0].evidence.estimatedFrequencyHz - 3164.7) < 2);
    assert.ok(Math.abs(second.findings[0].evidence.estimatedFrequencyHz - 2579.4) < 2);
    assert.equal(third.status, "ready");
    assert.equal(third.totalFindings, 0);
    assertNoPrivateEvidence(results[2]);
    assertNoPrivateEvidence(results[4]);
  });
});

test("silent recordings have no applicable spectral or localized evidence", async () => {
  await withDecoder(() => makeBuffer(new Float32Array(rate)), async ({ results, analyze }) => {
    await analyze();
    const analysis = results.at(-1);
    assert.equal(analysis.status, "Silent recording");
    assert.deepEqual(getLocalizedAudioFindings(analysis), { status: "not-applicable" });
    assert.deepEqual(getSpectralAudioFindings(analysis), { status: "not-applicable" });
  });
});

test("a valid short recording keeps legacy measurements but explicitly lacks sufficient spectral duration", async () => {
  await withDecoder(() => makeBuffer(render(0.12, bed)), async ({ results, analyze }) => {
    await analyze();
    const analysis = results.at(-1);
    assert.equal(analysis.status, "Ready");
    assert.equal(getLocalizedAudioFindings(analysis).status, "ready");
    const spectral = getSpectralAudioFindings(analysis);
    assert.equal(spectral.status, "insufficient-duration");
    assert.equal(spectral.analyzedWindows, 0);
    assert.deepEqual(spectral.findings, []);
  });
});

test("unsupported multichannel spectral input does not block localized or legacy analysis", async () => {
  const samples = mixedRecording();
  await withDecoder(() => makeBuffer(samples, samples, samples), async ({ results, analyze }) => {
    await analyze();
    const analysis = results.at(-1);
    assert.equal(analysis.status, "Ready");
    assert.equal(analysis.channels, 3);
    assert.equal(getLocalizedAudioFindings(analysis).status, "ready");
    assert.equal(getLocalizedAudioFindings(analysis).totalFindings, 2);
    assert.deepEqual(getSpectralAudioFindings(analysis), { status: "unavailable" });
  });
});

test("a spectral-only failure preserves completed localized measurements and does not imply zero findings", async () => {
  const samples = mixedRecording();
  let reads = 0;
  const decoded = makeBuffer(samples);
  decoded.getChannelData = () => {
    reads++;
    if (reads === 5) throw new Error("Synthetic spectral-only failure");
    return samples;
  };
  await withDecoder(() => decoded, async ({ results, analyze }) => {
    await analyze();
    assert.equal(reads, 5);
    const analysis = results.at(-1);
    assert.equal(analysis.status, "Ready");
    assert.equal(getLocalizedAudioFindings(analysis).totalFindings, 2);
    assert.deepEqual(getSpectralAudioFindings(analysis), { status: "unavailable" });
  });
});

test("a localized-only failure does not suppress independent spectral evidence", async () => {
  const samples = mixedRecording();
  let reads = 0;
  const decoded = makeBuffer(samples);
  decoded.getChannelData = () => {
    reads++;
    if (reads === 4) throw new Error("Synthetic localized-only failure");
    return samples;
  };
  await withDecoder(() => decoded, async ({ results, analyze }) => {
    await analyze();
    assert.equal(reads, 5);
    const analysis = results.at(-1);
    assert.equal(analysis.status, "Ready");
    assert.deepEqual(getLocalizedAudioFindings(analysis), { status: "unavailable" });
    assert.equal(getSpectralAudioFindings(analysis).totalFindings, 1);
  });
});

test("invalid legacy data fails closed without publishing either private screen", async () => {
  await withDecoder(() => makeBuffer(Float32Array.of(0.2, NaN)), async ({ results, analyze }) => {
    await analyze();
    assert.deepEqual(results.at(-1), { status: "Unavailable" });
    assertNoPrivateEvidence(results.at(-1));
  });
});

test("abort during spectral window processing prevents publication of either screen", async () => {
  const controller = new AbortController();
  const samples = mixedRecording();
  let reads = 0;
  const decoded = makeBuffer(samples);
  decoded.getChannelData = () => {
    reads++;
    if (reads === 5) setTimeout(() => controller.abort(), 0);
    return samples;
  };
  await withDecoder(() => decoded, async ({ results, calls, analyze }) => {
    await analyze(controller.signal);
    assert.equal(calls.decode, 1);
    assert.equal(reads, 5);
    assert.deepEqual(results, [{ status: "Analyzing audio..." }]);
    assertNoPrivateEvidence(results[0]);
  });
});

test("abort before or during decode never publishes spectral evidence", async () => {
  const before = new AbortController();
  before.abort();
  const during = new AbortController();
  await withDecoder(() => {
    during.abort();
    return makeBuffer(mixedRecording());
  }, async ({ results, calls, analyze }) => {
    await analyze(before.signal);
    assert.equal(calls.decode, 0);
    assert.deepEqual(results, []);
    await analyze(during.signal);
    assert.deepEqual(results, [{ status: "Analyzing audio..." }]);
    assertNoPrivateEvidence(results[0]);
  });
});

test("aborting an older spectral scan cannot erase or contaminate a later recording", async () => {
  const controller = new AbortController();
  const old = makeBuffer(mixedRecording());
  const latest = makeBuffer(mixedRecording(2579.4));
  const channel = old.getChannelData(0);
  let reads = 0;
  old.getChannelData = () => {
    reads++;
    if (reads === 5) setTimeout(() => controller.abort(), 0);
    return channel;
  };
  let decode = 0;
  await withDecoder(() => decode++ === 0 ? old : latest, async ({ analyze, calls }) => {
    const discarded = [];
    const current = [];
    await analyze(controller.signal, discarded);
    await analyze(undefined, current);
    assert.equal(calls.decode, 2);
    assert.deepEqual(discarded, [{ status: "Analyzing audio..." }]);
    assertNoPrivateEvidence(discarded[0]);
    assert.equal(current.length, 2);
    const result = getSpectralAudioFindings(current[1]);
    assert.equal(result.totalFindings, 1);
    assert.ok(Math.abs(result.findings[0].evidence.estimatedFrequencyHz - 2579.4) < 2);
    assert.equal(getLocalizedAudioFindings(current[1]).totalFindings, 2);
  });
});

test("legacy and demo-shaped values cannot retrieve live spectral evidence", () => {
  for (const value of [null, undefined, 1, "Ready", {}, { status: "Ready" }, { status: "Demo" }]) {
    assertNoPrivateEvidence(value);
  }
});
