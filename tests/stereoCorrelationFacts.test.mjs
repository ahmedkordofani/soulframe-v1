import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildAudioFactRows } from "../src/analysis/audioAnalysis.js";

const base = {
  status: "Ready",
  peakDb: "-6.0 dB",
  clippingRisk: "Low",
  dynamics: "Moderate",
  sampleRate: 48000,
  channels: 2,
};

function getRow(data, options = { includeStereoCorrelation: true }) {
  return buildAudioFactRows(
    null,
    { ...base, stereoCorrelation: data },
    "Draft",
    options
  ).find((row) => row.label === "Draft Stereo Correlation");
}

test("perfectly correlated stereo displays +1 relationship", () => {
  assert.equal(
    getRow({ status: "measured", correlation: 1 }).value,
    "1.00 (zero-lag)"
  );
});

test("opposite polarity displays negative correlation", () => {
  assert.equal(
    getRow({ status: "measured", correlation: -1 }).value,
    "-1.00 (zero-lag)"
  );
});

test("zero correlation displays a neutral numeric measurement", () => {
  assert.equal(
    getRow({ status: "measured", correlation: 0 }).value,
    "0.00 (zero-lag)"
  );
});

test("mono audio has no stereo correlation value", () => {
  assert.equal(
    getRow({ status: "not-applicable", channelCount: 1 }).value,
    "Not applicable (mono)"
  );
});

test("silent and one-channel-silent recordings are explicit", () => {
  assert.equal(
    getRow({ status: "silent", correlation: null }).value,
    "Silent stereo audio"
  );

  assert.equal(
    getRow({ status: "one-channel-silent", correlation: null }).value,
    "One channel silent"
  );
});

test("missing correlation does not add a report row", () => {
  const rows = buildAudioFactRows(
    null,
    base,
    "Draft",
    { includeStereoCorrelation: true }
  );

  assert.ok(!rows.some((row) => row.label.endsWith("Stereo Correlation")));
});

test("downloadable report rows exclude correlation by default", () => {
  assert.equal(
    getRow({ status: "measured", correlation: 0.8 }, {}),
    undefined
  );
});

test("only on-screen calls enable correlation", () => {
  const source = readFileSync(
    new URL("../src/App.jsx", import.meta.url),
    "utf8"
  );

  assert.match(source, /includeStereoCorrelation: true/);

  assert.match(
    source,
    /buildAudioFactRows\(draftAudioMetadata, draftAudioAnalysis, "Draft", \{ includeEvidenceClassification: true \}\)/
  );

  assert.match(
    source,
    /buildAudioFactRows\(humanizedAudioMetadata, humanizedAudioAnalysis, "Edit", \{ includeEvidenceClassification: true \}\)/
  );
});