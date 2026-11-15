import test from "node:test";
import assert from "node:assert/strict";
import { buildAudioFactRows } from "../src/analysis/audioAnalysis.js";

const analysis = {
  status: "Ready",
  peakDb: "1.9 dB",
  clippingRisk: "High",
  dynamics: "Wide",
  sampleRate: 48000,
  channels: 2,
  sourceWav: {
    container: "WAV",
    encoding: "PCM",
    sampleRate: 44100,
    bitDepth: 16,
    channels: 2,
  },
  sourcePcm16Peak: {
    peak: 0.5,
    peakDb: 20 * Math.log10(0.5),
    sampleRate: 44100,
    channels: 2,
    frames: 2,
  },
};

function screenRows(value = analysis) {
  return buildAudioFactRows(null, value, "Draft", {
    includeSourceWav: true,
  });
}

function getValue(rows, label) {
  return rows.find((row) => row.label === label)?.value;
}

test("original PCM16 peak is distinct from decoded peak", () => {
  const rows = screenRows();

  assert.equal(
    getValue(rows, "Draft Source PCM16 Sample Peak"),
    "-6.02 dBFS"
  );

  assert.equal(
    getValue(rows, "Draft Decoded Peak"),
    "1.9 dB"
  );
});

test("source and decoded sample rates remain separate", () => {
  const rows = screenRows();

  assert.equal(
    getValue(rows, "Draft Source WAV Sample Rate"),
    "44100 Hz"
  );

  assert.equal(
    getValue(rows, "Draft Decoded Analysis Sample Rate"),
    "48000 Hz"
  );
});

test("silent source PCM16 data is displayed safely", () => {
  const rows = screenRows({
    ...analysis,
    sourcePcm16Peak: {
      ...analysis.sourcePcm16Peak,
      peak: 0,
      peakDb: null,
    },
  });

  assert.equal(
    getValue(rows, "Draft Source PCM16 Sample Peak"),
    "Silent"
  );
});

test("unsupported source preserves decoded measurements", () => {
  const rows = screenRows({
    ...analysis,
    sourceWav: null,
    sourcePcm16Peak: null,
  });

  assert.equal(
    getValue(rows, "Draft Source PCM16 Sample Peak"),
    undefined
  );

  assert.equal(
    getValue(rows, "Draft Decoded Peak"),
    "1.9 dB"
  );
});

test("downloadable report defaults remain unchanged", () => {
  const rows = buildAudioFactRows(null, analysis, "Draft");

  assert.equal(
    getValue(rows, "Draft Peak"),
    "1.9 dB"
  );

  assert.equal(
    getValue(rows, "Draft Source PCM16 Sample Peak"),
    undefined
  );
});