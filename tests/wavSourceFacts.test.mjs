import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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
};

function screenRows(value = analysis) {
  return buildAudioFactRows(null, value, "Draft", {
    includeSourceWav: true,
  });
}

function valueOf(rows, label) {
  return rows.find((row) => row.label === label)?.value;
}

test("source and decoded sample rates remain distinct", () => {
  const rows = screenRows();

  assert.equal(valueOf(rows, "Draft Source WAV Sample Rate"), "44100 Hz");
  assert.equal(valueOf(rows, "Draft Decoded Analysis Sample Rate"), "48000 Hz");
});

test("original WAV encoding, bit depth and channels are displayed", () => {
  const rows = screenRows();

  assert.equal(valueOf(rows, "Draft Source WAV Encoding"), "PCM");
  assert.equal(valueOf(rows, "Draft Source WAV Bit Depth"), "16-bit");
  assert.equal(valueOf(rows, "Draft Source WAV Channels"), "2");
});

test("decoded peak is clearly labelled as decoded", () => {
  assert.equal(valueOf(screenRows(), "Draft Decoded Peak"), "1.9 dB");
});

test("unsupported source still retains decoded measurements", () => {
  const rows = screenRows({ ...analysis, sourceWav: null });

  assert.equal(valueOf(rows, "Draft Source WAV Sample Rate"), undefined);
  assert.equal(valueOf(rows, "Draft Decoded Analysis Sample Rate"), "48000 Hz");
  assert.equal(valueOf(rows, "Draft Decoded Peak"), "1.9 dB");
});

test("legacy report formatting remains unchanged by default", () => {
  const rows = buildAudioFactRows(null, analysis, "Draft");

  assert.equal(valueOf(rows, "Draft Peak"), "1.9 dB");
  assert.equal(valueOf(rows, "Draft Sample Rate"), "48000 Hz");
  assert.equal(valueOf(rows, "Draft Channels"), "2");
  assert.equal(valueOf(rows, "Draft Source WAV Sample Rate"), undefined);
});

test("only on-screen report calls opt into source WAV fields", () => {
  const source = readFileSync(
    new URL("../src/App.jsx", import.meta.url),
    "utf8"
  );

  assert.equal(
    (source.match(/includeSourceWav: true/g) || []).length,
    2
  );

  assert.match(
    source,
    /buildAudioFactRows\(draftAudioMetadata, draftAudioAnalysis, "Draft", \{ includeEvidenceClassification: true \}\)/
  );

  assert.match(
    source,
    /buildAudioFactRows\(humanizedAudioMetadata, humanizedAudioAnalysis, "Edit", \{ includeEvidenceClassification: true \}\)/
  );
});