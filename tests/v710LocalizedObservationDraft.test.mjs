import test from "node:test";
import assert from "node:assert/strict";
import { loadAudioHealthCheck, getLocalizedAudioFindings } from "../src/analysis/audioAnalysis.js";
import {
  buildLocalizedObservationDraft,
  formatLocalizedObservationTimestamp,
  isLocalizedDraftCurrent,
} from "../src/listening/localizedObservationDraft.js";

const url = "blob:synthetic-draft";
let live;
let finding;

async function getLiveAnalysis() {
  const previousFetch = globalThis.fetch;
  const previousWindow = globalThis.window;
  const hadWindow = Object.hasOwn(globalThis, "window");
  const rate = 44100;
  const samples = new Float32Array(rate * 2).fill(0.2);
  samples[rate + 1234] = 1;
  try {
    globalThis.fetch = async () => ({ arrayBuffer: async () => new ArrayBuffer(16) });
    globalThis.window = {
      OfflineAudioContext: class {
        async decodeAudioData() {
          return { sampleRate: rate, numberOfChannels: 1, length: samples.length, getChannelData: () => samples };
        }
      },
    };
    let result;
    await loadAudioHealthCheck(url, (analysis) => { result = analysis; });
    assert.equal(result.status, "Ready");
    return result;
  } finally {
    globalThis.fetch = previousFetch;
    if (hadWindow) globalThis.window = previousWindow;
    else delete globalThis.window;
  }
}

test.before(async () => {
  live = await getLiveAnalysis();
  finding = getLocalizedAudioFindings(live).findings[0];
});

function seed(overrides = {}) {
  return buildLocalizedObservationDraft({
    reviewMode: "draft", analysis: live, audioUrl: url,
    selection: { analysis: live, audioUrl: url, finding },
    timestamp: "", observation: "", suggestedAction: "", confirmed: false,
    ...overrides,
  });
}

test("whole-second form timestamp is floored without changing the measured timecode", () => {
  assert.equal(formatLocalizedObservationTimestamp(finding.startSeconds), "00:01");
  assert.ok(finding.startSeconds > 1);
  assert.equal(formatLocalizedObservationTimestamp(3661.95), "01:01:01");
  assert.equal(formatLocalizedObservationTimestamp(359999.99), "99:59:59");
  for (const invalid of [-1, NaN, Infinity, 360000, "1"]) {
    assert.equal(formatLocalizedObservationTimestamp(invalid), null);
  }
});

test("explicit live draft selection supplies only timestamp, correction and recording identity", () => {
  const result = seed();
  assert.equal(result.status, "ready");
  assert.equal(result.timestamp, "00:01");
  assert.equal(result.suggestedAction, finding.nextAction);
  assert.deepEqual(result.binding, { analysis: live, audioUrl: url });
  assert.equal(result.binding.analysis, live);
  assert.deepEqual(Object.keys(result), ["status", "timestamp", "suggestedAction", "binding"]);
});

test("a filled timestamp, note, correction or confirmation prevents any automatic overwrite", () => {
  for (const occupied of [
    { timestamp: "00:02" }, { observation: "My note" },
    { suggestedAction: "My repair" }, { confirmed: true }, { observation: " " },
  ]) {
    assert.deepEqual(seed(occupied), { status: "occupied" });
  }
});

test("comparison mode and nonlocal audio are ineligible for direct observation seeding", () => {
  assert.deepEqual(seed({ reviewMode: "compare" }), { status: "unavailable" });
  assert.deepEqual(seed({
    audioUrl: "https://example.invalid/audio.wav",
    selection: { analysis: live, audioUrl: "https://example.invalid/audio.wav", finding },
  }), { status: "unavailable" });
});

test("copied, fabricated and unmatched recording candidates are rejected", () => {
  assert.deepEqual(seed({ selection: { analysis: live, audioUrl: url, finding: { ...finding } } }), { status: "unavailable" });
  assert.deepEqual(seed({ selection: { analysis: live, audioUrl: "blob:old", finding } }), { status: "unavailable" });
  const copied = { ...live };
  assert.deepEqual(seed({
    analysis: copied, selection: { analysis: copied, audioUrl: url, finding },
  }), { status: "unavailable" });
});

test("a selected binding becomes stale on recording replacement, reset or comparison mode", async () => {
  const { binding } = seed();
  assert.equal(isLocalizedDraftCurrent(binding, "draft", live, url), true);
  assert.equal(isLocalizedDraftCurrent(binding, "draft", live, "blob:new"), false);
  assert.equal(isLocalizedDraftCurrent(binding, "draft", null, ""), false);
  assert.equal(isLocalizedDraftCurrent(binding, "compare", live, url), false);
  const replacement = await getLiveAnalysis();
  assert.equal(isLocalizedDraftCurrent(binding, "draft", replacement, url), false);
  assert.deepEqual(seed({ analysis: replacement }), { status: "unavailable" });
});

test("the helper never treats an empty or unavailable analysis as a usable correction", () => {
  for (const invalid of [null, {}, { status: "Unavailable" }, { status: "Silent recording" }]) {
    assert.deepEqual(seed({
      analysis: invalid, selection: { analysis: invalid, audioUrl: url, finding },
    }), { status: "unavailable" });
  }
});
