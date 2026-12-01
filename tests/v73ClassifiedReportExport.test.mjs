import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

import {
  buildAudioFactRows,
} from "../src/analysis/audioAnalysis.js";

const source = readFileSync(
  new URL("../src/App.jsx", import.meta.url),
  "utf8"
);

const startMarker =
  "// BEGIN CLASSIFIED AUDIO EVIDENCE EXPORT";

const endMarker =
  "// END CLASSIFIED AUDIO EVIDENCE EXPORT";

const start = source.indexOf(startMarker);
const end = source.indexOf(endMarker);

assert.ok(start >= 0);
assert.ok(end > start);

const block = source.slice(
  start + startMarker.length,
  end
);

const metadata = {
  duration: 237,
  size: 5567938,
};

const draft = {
  status: "Ready",
  peakDb: "-1.6 dB",
  clippingRisk: "Low",
  dynamics: "Moderate",
  sampleRate: 48000,
  channels: 2,
  brightness: "Dark / Warm",
  textureStability: "Unstable / Busy",
};

const revised = {
  ...draft,
  peakDb: "1.9 dB",
  clippingRisk: "High",
  dynamics: "Wide",
};

function render(overrides = {}, rowBuilder = buildAudioFactRows) {
  const context = {
    lines: [],
    reviewMode: "compare",
    draftAudioMetadata: metadata,
    humanizedAudioMetadata: metadata,
    draftAudioAnalysis: draft,
    humanizedAudioAnalysis: revised,
    buildAudioFactRows: rowBuilder,
    ...overrides,
  };

  runInNewContext(block, context);

  return context.lines.join("\n");
}

function sections(text) {
  const [measurements, indicators] = text.split(
    "SIGNAL-BASED INDICATORS - HEURISTICS"
  );

  assert.ok(indicators);

  return { measurements, indicators };
}

test("full report measurement section excludes heuristic fields", () => {
  const { measurements } = sections(render());

  assert.match(
    measurements,
    /REAL AUDIO FACTS - MEASUREMENTS/
  );

  for (const marker of [
    "Draft Duration:",
    "Draft Size:",
    "Draft Peak: -1.6 dB",
    "Edit Peak: 1.9 dB",
    "Draft Sample Rate:",
    "Edit Channels:",
  ]) {
    assert.ok(measurements.includes(marker), marker);
  }

  assert.doesNotMatch(
    measurements,
    /Clipping Risk:|Dynamics:|Technical Readiness:|Brightness:|Texture Stability:/
  );
});

test("signal indicators are grouped separately and qualified", () => {
  const { indicators } = sections(render());

  assert.match(indicators, /Draft Clipping Risk: Low/);
  assert.match(indicators, /Edit Clipping Risk: High/);
  assert.match(indicators, /Draft Dynamics: Moderate/);
  assert.match(indicators, /Edit Dynamics: Wide/);
  assert.match(indicators, /Technical Readiness:/);
  assert.match(indicators, /Texture Stability:/);
  assert.match(indicators, /not verified musical assessments/);

  assert.doesNotMatch(
    indicators,
    /Draft Duration:|Edit Peak:|Sample Rate:/
  );
});

test("draft mode excludes retained revised recording evidence", () => {
  const text = render({ reviewMode: "draft" });

  assert.match(text, /Draft Peak: -1.6 dB/);
  assert.doesNotMatch(text, /Edit Peak:|Edit Clipping Risk:/);
});

test("pending analysis is reported separately from measurements", () => {
  const text = render({
    draftAudioAnalysis: { status: "Waiting" },
    humanizedAudioAnalysis: { status: "Error" },
  });

  assert.match(text, /Draft Duration:/);
  assert.match(text, /AUDIO ANALYSIS STATUS/);
  assert.match(text, /Draft Analysis: Waiting/);
  assert.match(text, /Edit Analysis: Error/);

  assert.match(
    text,
    /No completed signal-based indicators available/
  );

  assert.doesNotMatch(text, /Technical Readiness:|Clipping Risk:/);
});

test("empty projects do not generate technical findings", () => {
  const text = render({
    draftAudioMetadata: null,
    humanizedAudioMetadata: null,
    draftAudioAnalysis: null,
    humanizedAudioAnalysis: null,
  });

  assert.match(text, /No audio measurements available/);
  assert.match(text, /No completed signal-based indicators available/);
  assert.doesNotMatch(text, /Draft Peak:|Edit Peak:|\/100/);
});

test("unclassified rows cannot appear as verified measurements", () => {
  const text = render(
    { reviewMode: "draft" },
    () => [
      { label: "Unclassified test row", value: "Example" },
    ]
  );

  const { measurements } = sections(text);

  assert.doesNotMatch(measurements, /Unclassified test row/);
  assert.match(text, /UNCLASSIFIED AUDIO EVIDENCE/);
  assert.match(text, /Classification unavailable/);
  assert.match(text, /Unclassified test row: Example/);
});

test("existing export privacy and optional field boundaries are retained", () => {
  const text = render({
    draftAudioMetadata: {
      ...metadata,
      name: "PRIVATE_FILENAME.wav",
      sha256: "a".repeat(64),
    },
    draftAudioAnalysis: {
      ...draft,
      producerNotes: "PRIVATE_PRODUCER_NOTE",
      sourceWav: {
        sampleRate: 44100,
        channels: 2,
        bitDepth: 16,
        encoding: "PCM",
      },
      sourcePcm16Peak: { peakDb: -1.25 },
      stereoBalance: { leftRms: 0.1, rightRms: 0.2 },
      stereoCorrelation: { value: 0.5 },
    },
  });

  assert.doesNotMatch(
    text,
    /PRIVATE_|sha256|a{64}|Source WAV|Source PCM16|Stereo Balance|Stereo Correlation/
  );
});

test("full report session scores are explicitly qualified as heuristics", () => {
  const match = source.match(
    /^function buildFullReportText\([\s\S]*?^\}[ \t]*\r?$/m
  );

  assert.ok(match);
  assert.ok(match[0].includes(startMarker));
  assert.ok(match[0].includes(endMarker));

  assert.ok(match[0].includes(
    "Technical Readiness (heuristic):"
  ));

  assert.ok(match[0].includes(
    "Humanization Priority (heuristic):"
  ));
});
