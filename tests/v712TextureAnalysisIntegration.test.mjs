import test from "node:test";
import assert from "node:assert/strict";
import {
  loadAudioHealthCheck,
  getLocalizedAudioFindings,
  getSpectralAudioFindings,
  getTextureAudioFindings,
} from "../src/analysis/audioAnalysis.js";

import { scanSpectralAudioFindings, getSpectralTextureFindings } from "../src/analysis/spectralAudioFindings.js";
import { createSpectralTextureScreen } from "../src/analysis/spectralTextureFindings.js";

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
      "blob:synthetic-texture-audio", (value) => destination.push(value), signal,
    );
    await run({ results, calls, analyze });
    assert.equal(calls.playback, 0);
  } finally {
    globalThis.fetch = oldFetch;
    if (hadWindow) globalThis.window = oldWindow;
    else delete globalThis.window;
  }
}

const high = [2800, 3200, 3700, 4250, 4750, 5200, 5700, 6250, 6800, 7300, 7800];
function texture(t, strength = 1) {
  const amplitude = strength * (0.024 + 0.045 * (1 + Math.sin(2 * Math.PI * 3 * t)) / 2);
  return high.reduce((total, hz) => total + tone(hz, t, amplitude), 0);
}
const textured = (seconds = 2.5) => render(seconds, (t) => bed(t) + texture(t));
const noYield = async () => {};
const scan = (samples, options = {}) => scanSpectralAudioFindings(makeBuffer(samples), { yieldControl: noYield, ...options });

test("one existing decode supplies waveform, narrow-tone and texture evidence independently", async () => {
  const samples = render(5, (t) => bed(t) + (t > 0.8 && t < 1.8 ? tone(3164.7, t, 0.15) : 0) + (t > 2.2 ? texture(t) : 0));
  samples[1000] = 1;
  samples.fill(0, 8820, 13230);
  const saved = samples.slice();
  let reads = 0;
  const b = makeBuffer(samples);
  b.getChannelData = () => { reads++; return samples; };
  await withDecoder(() => b, async ({ results, calls, analyze }) => {
    await analyze();
    assert.deepEqual(calls, { fetch: 1, decode: 1, contexts: 1, playback: 0 });
    assert.equal(reads, 5);
    const a = results.at(-1);
    assert.equal(a.status, "Ready");
    assert.equal(getLocalizedAudioFindings(a).totalFindings, 2);
    assert.ok(getSpectralAudioFindings(a).findings.some((f) => Math.abs(f.evidence.estimatedFrequencyHz - 3164.7) < 2));
    const r = getTextureAudioFindings(a);
    assert.equal(r.status, "ready");
    assert.equal(r.totalFindings, 1);
    assert.ok(r.findings[0].startSeconds >= 2.1);
    assert.ok(r.findings[0].endSeconds <= 5);
    assert.deepEqual(samples, saved);
  });
});

test("texture evidence consumes each ordered channel spectrum from the single existing FFT storage", async () => {
  const samples = textured();
  const b = makeBuffer(samples, samples);
  let storage;
  let seen = 0;
  let reads = 0;
  const original = b.getChannelData;
  b.getChannelData = (channel) => { reads++; return original(channel); };
  const result = await scanSpectralAudioFindings(b, {
    yieldControl: noYield,
    textureScreenFactory(config) {
      const reducer = createSpectralTextureScreen(config);
      return {
        shouldObserve: reducer.shouldObserve,
        observe(start, channel, power) {
          storage ??= power;
          assert.equal(power, storage);
          assert.equal(channel, seen % 2);
          assert.equal(start, Math.floor(seen / 2) * config.hopFrames);
          seen++;
          reducer.observe(start, channel, power);
        },
        finish: () => reducer.finish(),
      };
    },
  });
  assert.equal(reads, 2);
  assert.equal(seen, result.analyzedWindows * 2);
  const textureResult = getSpectralTextureFindings(result);
  assert.equal(textureResult.totalFindings, 1);
  assert.deepEqual(textureResult.findings[0].evidence.affectedChannels, [1, 2]);
});

test("new screen does not change narrow-tone results even if disabled", async () => {
  const samples = render(2.5, (t) => bed(t) + tone(3164.7, t, 0.15));
  const standard = await scan(samples);
  const failed = await scan(samples, { textureScreenFactory() { throw new Error("fixture"); } });
  assert.deepEqual(standard, failed);
  assert.equal(standard.totalFindings, 1);
  assert.deepEqual(getSpectralTextureFindings(failed), { status: "unavailable" });
  assert.equal(getSpectralTextureFindings(standard).totalFindings, 0);
});

test("reducer observe failure cannot expose partial findings or erase ringing", async () => {
  const samples = render(2.5, (t) => bed(t) + tone(3164.7, t, 0.15));
  const expected = await scan(samples);
  let calls = 0;
  let finished = false;
  const r = await scan(samples, {
    textureScreenFactory() {
      return {
        shouldObserve: true,
        observe() { calls++; if (calls === 3) throw new Error("fixture"); },
        finish() { finished = true; throw new Error("must not finish"); },
      };
    },
  });
  assert.equal(calls, 3);
  assert.equal(finished, false);
  assert.deepEqual(r, expected);
  assert.deepEqual(getSpectralTextureFindings(r), { status: "unavailable" });
});

test("reducer finish failure leaves valid tone measurements intact", async () => {
  const samples = render(2.5, (t) => bed(t) + tone(3164.7, t, 0.15));
  const r = await scan(samples, {
    textureScreenFactory() {
      return { shouldObserve: false, finish() { throw new Error("fixture"); } };
    },
  });
  assert.equal(r.totalFindings, 1);
  assert.deepEqual(getSpectralTextureFindings(r), { status: "unavailable" });
});

test("texture findings are identity-bound and never serialized in spectral or legacy results", async () => {
  await withDecoder(() => makeBuffer(textured()), async ({ results, analyze }) => {
    await analyze();
    const a = results.at(-1);
    const s = getSpectralAudioFindings(a);
    assert.equal(getTextureAudioFindings(a).totalFindings, 1);
    assert.equal(getTextureAudioFindings(a), getSpectralTextureFindings(s));
    assert.equal(Object.getOwnPropertySymbols(a).length, 0);
    assert.equal(Object.getOwnPropertySymbols(s).length, 0);
    for (const item of [a, s]) assert.doesNotMatch(JSON.stringify(item), /fluctuating-upper-band-energy|relativeRangeDb|uneven shimmer|textureFindings/);
    for (const value of [null, undefined, {}, { status: "Ready" }, { ...a }, JSON.parse(JSON.stringify(a)), results[0]]) {
      assert.equal(getTextureAudioFindings(value), null);
    }
    assert.equal(getSpectralTextureFindings({ ...s }), null);
    assert.equal(getSpectralTextureFindings(JSON.parse(JSON.stringify(s))), null);
  });
});

test("new recordings do not inherit prior texture evidence", async () => {
  let index = 0;
  const buffers = [makeBuffer(textured()), makeBuffer(render(2.5, bed))];
  await withDecoder(() => buffers[index++], async ({ results, analyze }) => {
    await analyze();
    await analyze();
    const first = getTextureAudioFindings(results[1]);
    const second = getTextureAudioFindings(results[3]);
    assert.equal(first.totalFindings, 1);
    assert.equal(second.status, "ready");
    assert.equal(second.totalFindings, 0);
    assert.notEqual(first, second);
  });
});

test("short but otherwise valid audio has explicit insufficient texture duration", async () => {
  for (const duration of [0.1, 1]) {
    await withDecoder(() => makeBuffer(render(duration, bed)), async ({ results, analyze }) => {
      await analyze();
      assert.equal(results.at(-1).status, "Ready");
      assert.equal(getTextureAudioFindings(results.at(-1)).status, "insufficient-duration");
    });
  }
});

test("lower decoded rates can retain a standalone tone result while texture resolution is unsupported", async () => {
  const sampleRate = 16000;
  const samples = Float32Array.from({ length: 2 * sampleRate }, (_, i) => bed(i / sampleRate) + tone(3164.7, i / sampleRate, 0.15));
  const r = await scanSpectralAudioFindings({ ...makeBuffer(samples), sampleRate }, { yieldControl: noYield });
  assert.equal(r.status, "ready");
  assert.equal(r.totalFindings, 1);
  assert.equal(getSpectralTextureFindings(r).status, "unsupported-resolution");
});

test("silent and unsupported multichannel audio do not pretend to have a clean texture screen", async () => {
  const silence = new Float32Array(rate);
  const samples = textured();
  for (const [b, status] of [[makeBuffer(silence), "not-applicable"], [makeBuffer(samples, samples, samples), "unavailable"]]) {
    await withDecoder(() => b, async ({ results, analyze }) => {
      await analyze();
      assert.deepEqual(getTextureAudioFindings(results.at(-1)), { status });
      assert.equal(getLocalizedAudioFindings(results.at(-1)).status, status === "unavailable" ? "ready" : "not-applicable");
    });
  }
});

test("a spectral-only read failure marks texture unavailable without discarding waveform evidence", async () => {
  const samples = textured();
  let reads = 0;
  const b = makeBuffer(samples);
  b.getChannelData = () => {
    if (++reads === 5) throw new Error("fixture");
    return samples;
  };
  await withDecoder(() => b, async ({ results, analyze }) => {
    await analyze();
    assert.equal(results.at(-1).status, "Ready");
    assert.deepEqual(getTextureAudioFindings(results.at(-1)), { status: "unavailable" });
    assert.equal(getLocalizedAudioFindings(results.at(-1)).status, "ready");
  });
});

test("abort during shared FFT processing never finishes the texture reducer", async () => {
  const controller = new AbortController();
  let observations = 0;
  let finished = false;
  await assert.rejects(scan(textured(), {
    signal: controller.signal,
    yieldControl: async () => controller.abort(),
    textureScreenFactory(config) {
      const screen = createSpectralTextureScreen(config);
      return {
        shouldObserve: true,
        observe(...args) { observations++; screen.observe(...args); },
        finish() { finished = true; return screen.finish(); },
      };
    },
  }), { name: "AbortError" });
  assert.ok(observations > 0);
  assert.equal(finished, false);
});

test("aborted analysis publishes no partial texture evidence and a new recording still completes", async () => {
  const controller = new AbortController();
  const samples = textured();
  const b = makeBuffer(samples);
  let reads = 0;
  b.getChannelData = () => {
    if (++reads === 5) setTimeout(() => controller.abort(), 0);
    return samples;
  };
  let index = 0;
  await withDecoder(() => index++ === 0 ? b : makeBuffer(samples), async ({ results, analyze }) => {
    await analyze(controller.signal);
    assert.deepEqual(results, [{ status: "Analyzing audio..." }]);
    assert.equal(getTextureAudioFindings(results[0]), null);
    await analyze();
    assert.equal(getTextureAudioFindings(results.at(-1)).totalFindings, 1);
  });
});

test("invalid decoded data fails closed before texture publication", async () => {
  await withDecoder(() => makeBuffer(Float32Array.of(0.2, NaN)), async ({ results, analyze }) => {
    await analyze();
    assert.deepEqual(results.at(-1), { status: "Unavailable" });
    assert.equal(getTextureAudioFindings(results.at(-1)), null);
  });
});
