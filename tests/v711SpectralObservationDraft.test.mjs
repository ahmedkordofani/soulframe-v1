import test from "node:test";
import assert from "node:assert/strict";
import { loadAudioHealthCheck, getSpectralAudioFindings, getLocalizedAudioFindings } from "../src/analysis/audioAnalysis.js";
import { buildLocalizedObservationDraft, isLocalizedDraftCurrent, formatLocalizedObservationTimestamp } from "../src/listening/localizedObservationDraft.js";

const url = "blob:spectral-draft";
let live, replacement, finding;

async function analyze(frequency) {
  const oldFetch = globalThis.fetch;
  const oldWindow = globalThis.window;
  const hadWindow = Object.hasOwn(globalThis, "window");
  const rate = 44100;
  const sine = (hz, t, amplitude) => amplitude * Math.sin(2 * Math.PI * hz * t);
  const samples = Float32Array.from({ length: rate * 4 }, (_, i) => {
    const t = i / rate;
    return sine(213, t, 0.20) + sine(371, t, 0.12) +
      (t >= 1.2 && t < 3 ? sine(frequency, t, 0.12) : 0);
  });
  samples[4410] = 1;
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
    globalThis.fetch = oldFetch;
    if (hadWindow) globalThis.window = oldWindow;
    else delete globalThis.window;
  }
}

test.before(async () => {
  live = await analyze(3164.7);
  replacement = await analyze(4873);
  finding = getSpectralAudioFindings(live).findings[0];
  assert.ok(finding);
  assert.ok(Math.abs(finding.evidence.estimatedFrequencyHz - 3164.7) < 2);
});

function seed(overrides = {}) {
  return buildLocalizedObservationDraft({
    reviewMode: "draft", analysis: live, audioUrl: url,
    selection: { analysis: live, audioUrl: url, finding },
    timestamp: "", observation: "", suggestedAction: "", confirmed: false,
    ...overrides,
  });
}

test("live spectral selection fills only editable timestamp and conditional repair", () => {
  const result = seed();
  assert.equal(result.status, "ready");
  assert.equal(result.timestamp, formatLocalizedObservationTimestamp(finding.startSeconds));
  assert.equal(result.suggestedAction, finding.nextAction);
  assert.match(result.suggestedAction, /3160 Hz.*If you hear unwanted ringing/);
  assert.equal(result.binding.analysis, live);
  assert.equal(result.binding.audioUrl, url);
  assert.deepEqual(Object.keys(result), ["status", "timestamp", "suggestedAction", "binding"]);
});

test("spectral selection cannot overwrite any producer input", () => {
  for (const occupied of [{ timestamp: "00:02" }, { observation: "My note" },
    { suggestedAction: "My correction" }, { confirmed: true }]) {
    assert.deepEqual(seed(occupied), { status: "occupied" });
  }
});

test("spectral selection rejects copies fabricated candidates and other recording identities", () => {
  for (const invalid of [{ ...finding }, {}, getSpectralAudioFindings(replacement).findings[0]]) {
    assert.deepEqual(seed({ selection: { analysis: live, audioUrl: url, finding: invalid } }), { status: "unavailable" });
  }
  const copied = { ...live };
  assert.deepEqual(seed({ analysis: copied, selection: { analysis: copied, audioUrl: url, finding } }), { status: "unavailable" });
});

test("comparison and nonlocal audio cannot seed the draft observation", () => {
  assert.deepEqual(seed({ reviewMode: "compare" }), { status: "unavailable" });
  const external = "https://example.invalid/recording.wav";
  assert.deepEqual(seed({ audioUrl: external, selection: { analysis: live, audioUrl: external, finding } }), { status: "unavailable" });
});

test("a spectral draft binding becomes stale after replacement or review mode change", () => {
  const { binding } = seed();
  assert.equal(isLocalizedDraftCurrent(binding, "draft", live, url), true);
  assert.equal(isLocalizedDraftCurrent(binding, "draft", replacement, url), false);
  assert.equal(isLocalizedDraftCurrent(binding, "draft", live, "blob:replacement"), false);
  assert.equal(isLocalizedDraftCurrent(binding, "compare", live, url), false);
  assert.deepEqual(seed({ analysis: replacement }), { status: "unavailable" });
});

test("the same helper still accepts a real waveform candidate without mixing evidence", () => {
  const waveform = getLocalizedAudioFindings(live).findings[0];
  assert.equal(waveform.kind, "near-ceiling");
  const selected = seed({ selection: { analysis: live, audioUrl: url, finding: waveform } });
  assert.equal(selected.status, "ready");
  assert.equal(selected.suggestedAction, waveform.nextAction);
  assert.notEqual(selected.suggestedAction, finding.nextAction);
});
