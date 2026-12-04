import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  getReportEvidenceContext,
} from "../src/report/reportEvidenceContext.js";

import {
  buildV42ClientToneDrafts,
  buildV42BeforeAfterExplanation,
} from "../src/report/reportBuilders.js";

const source = readFileSync(
  new URL("../src/report/reportBuilders.js", import.meta.url),
  "utf8"
);

const ready = Object.freeze({
  status: "Ready",
  peakDb: "-1.6 dB",
  brightness: "Balanced",
  textureStability: "Stable",
  dynamics: "Moderate",
  clippingRisk: "Low",
  sampleRate: 48000,
  channels: 2,
});

const states = [
  undefined,
  null,
  {},
  { status: "Waiting" },
  { status: "Analyzing" },
  { status: "Error" },
  { status: "ready" },
  ready,
];

function getBuilderSource(name) {
  const pattern = new RegExp(
    "^export function " + name +
    "\\([\\s\\S]*?^\\}[ \\t]*\\r?$",
    "m"
  );

  const match = source.match(pattern);

  assert.ok(match, `${name} not found`);

  return match[0];
}

test("legacy client tone comparison uses shared evidence readiness", () => {
  const builder = getBuilderSource(
    "buildV42ClientToneDrafts"
  );

  assert.match(
    builder,
    /getReportEvidenceContext\(\{[\s\S]*?draftAudioAnalysis: comparisonAnalyses\?\.draft,[\s\S]*?humanizedAudioAnalysis: comparisonAnalyses\?\.revised,[\s\S]*?\}\)\.analysisComplete/
  );

  assert.doesNotMatch(
    builder,
    /comparisonAnalyses\?\.(draft|revised)\?\.status/
  );
});

test("legacy comparison explanation uses shared recording readiness", () => {
  const builder = getBuilderSource(
    "buildV42BeforeAfterExplanation"
  );

  assert.match(
    builder,
    /getReportEvidenceContext\(\{[\s\S]*?reviewMode: "compare"/
  );

  assert.match(
    builder,
    /const draftReady = evidenceContext\.draftAnalysisReady/
  );

  assert.match(
    builder,
    /const humanizedReady = evidenceContext\.revisedAnalysisReady/
  );
});

test("legacy comparison retains approval boundaries across analysis states", () => {
  for (const draft of states) {
    for (const revised of states) {
      const context = getReportEvidenceContext({
        reviewMode: "compare",
        draftAudioAnalysis: draft,
        humanizedAudioAnalysis: revised,
      });

      const result = buildV42BeforeAfterExplanation(
        draft, revised
      );

      assert.match(
        result.clientSafeLine,
        /producer approval/i
      );

      if (!context.analysisComplete) {
        assert.doesNotMatch(
          result.improvementLabel,
          /^(Improved|Lower review priority|Higher review priority|Unchanged review priority)$/i
        );
      }
    }
  }
});

test("client tone drafts continue to require producer approval", () => {
  for (const [mode, draft, revised] of [
    ["draft", null, null],
    ["draft", ready, null],
    ["compare", ready, null],
    ["compare", null, ready],
    ["compare", ready, ready],
  ]) {
    const active = mode === "compare"
      ? revised || draft
      : draft;

    const tones = buildV42ClientToneDrafts(
      undefined,
      mode,
      active,
      { draft, revised }
    );

    assert.ok(tones.length > 0);

    for (const tone of tones) {
      assert.match(
        tone.draft,
        /producer[\s\S]*approval/i
      );
    }
  }
});
