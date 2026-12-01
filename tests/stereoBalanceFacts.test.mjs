import test from "node:test";
import assert from "node:assert/strict";
import { buildAudioFactRows } from "../src/analysis/audioAnalysis.js";

const base = {
  status: "Ready",
  peakDb: "-6.0 dB",
  clippingRisk: "Low",
  dynamics: "Moderate",
  sampleRate: 48000,
  channels: 2,
};

function stereoRow(balance, options = { includeStereoBalance: true }) {
  return buildAudioFactRows(
    null,
    { ...base, stereoBalance: balance },
    "Draft",
    options
  ).find((row) => row.label === "Draft Stereo Balance");
}

test("existing report rows exclude stereo balance by default", () => {
  const balance = { status: "measured", balanceDb: 6.0206 };

  assert.equal(stereoRow(balance, undefined)?.value, "Left +6.02 dB RMS");
  assert.equal(stereoRow(balance, {})?.value, undefined);
});

test("left-heavy stereo displays measured RMS difference", () => {
  const row = stereoRow({ status: "measured", balanceDb: 6.0206 });
  assert.equal(row.value, "Left +6.02 dB RMS");
});

test("right-heavy stereo displays measured RMS difference", () => {
  const row = stereoRow({ status: "measured", balanceDb: -6.0206 });
  assert.equal(row.value, "Right +6.02 dB RMS");
});

test("equal channel levels display zero difference", () => {
  const row = stereoRow({ status: "measured", balanceDb: 0 });
  assert.equal(row.value, "0.00 dB RMS difference");
});

test("mono audio is identified as not applicable", () => {
  const row = stereoRow({ status: "not-applicable", channelCount: 1 });
  assert.equal(row.value, "Not applicable (mono)");
});

test("silent stereo audio does not display infinite values", () => {
  const row = stereoRow({ status: "silent", balanceDb: null });
  assert.equal(row.value, "Silent stereo audio");
});

test("one silent channel is identified", () => {
  const row = stereoRow({
    status: "one-channel-silent",
    leftRms: 0.5,
    rightRms: 0,
    balanceDb: null,
  });

  assert.equal(row.value, "Right channel silent");
});

test("legacy analysis without stereo data retains existing facts", () => {
  const rows = buildAudioFactRows(
    null,
    base,
    "Draft",
    { includeStereoBalance: true }
  );

  assert.ok(rows.some((row) => row.label === "Draft Peak"));
  assert.ok(!rows.some((row) => row.label === "Draft Stereo Balance"));
});

test("downloadable report calls retain their original arguments", async () => {
  const { readFileSync } = await import("node:fs");

  const source = readFileSync(
    new URL("../src/App.jsx", import.meta.url),
    "utf8"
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