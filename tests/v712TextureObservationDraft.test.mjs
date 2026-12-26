import test from "node:test";
import assert from "node:assert/strict";
import {
  loadAudioHealthCheck,
  getTextureAudioFindings,
} from "../src/analysis/audioAnalysis.js";

import { buildLocalizedObservationDraft, formatLocalizedObservationTimestamp } from "../src/listening/localizedObservationDraft.js";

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

const url = "blob:synthetic-texture-audio";
let live, replacement, finding;
test.before(async () => {
  await withDecoder(() => makeBuffer(textured()), async ({ results, analyze }) => {
    await analyze();
    live = results.at(-1);
    await analyze();
    replacement = results.at(-1);
  });
  assert.equal(live.status, "Ready");
  finding = getTextureAudioFindings(live).findings[0];
  assert.equal(finding.kind, "fluctuating-upper-band-energy");
});
function seed(overrides = {}) {
  return buildLocalizedObservationDraft({
    reviewMode: "draft", analysis: live, audioUrl: url,
    selection: { analysis: live, audioUrl: url, finding },
    timestamp: "", observation: "", suggestedAction: "", confirmed: false,
    ...overrides,
  });
}
test("texture handoff seeds only timestamp and conditional repair", () => {
  const result = seed();
  assert.equal(result.status, "ready");
  assert.equal(result.timestamp, formatLocalizedObservationTimestamp(finding.startSeconds));
  assert.equal(result.suggestedAction, finding.nextAction);
  assert.match(result.suggestedAction, /^If the brightness feels distracting/);
  assert.deepEqual(Object.keys(result), ["status", "timestamp", "suggestedAction", "binding"]);
  assert.equal(result.binding.analysis, live);
  assert.equal(result.binding.audioUrl, url);
});
test("texture handoff never overwrites producer notes or confirmation", () => {
  for (const occupied of [{ timestamp: "00:02" }, { observation: "My note" },
    { suggestedAction: "My correction" }, { confirmed: true }]) {
    assert.deepEqual(seed(occupied), { status: "occupied" });
  }
});
test("texture handoff rejects copied findings and replacement recording identity", () => {
  for (const invalid of [{ ...finding }, getTextureAudioFindings(replacement).findings[0]]) {
    assert.deepEqual(seed({ selection: { analysis: live, audioUrl: url, finding: invalid } }), { status: "unavailable" });
  }
  assert.deepEqual(seed({ analysis: replacement }), { status: "unavailable" });
});
test("texture handoff rejects compare mode, changed URL and non-local audio", () => {
  for (const changed of [{ reviewMode: "compare" }, { audioUrl: "blob:replacement" }, { audioUrl: "https://example.invalid/audio" }]) {
    assert.deepEqual(seed(changed), { status: "unavailable" });
  }
});
