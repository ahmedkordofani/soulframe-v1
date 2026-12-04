import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

import {
  getReportEvidenceContext,
} from "../src/report/reportEvidenceContext.js";

import {
  isReportAnalysisComplete,
} from "../src/report/reportReadiness.js";

const ready = Object.freeze({ status: "Ready" });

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

const source = readFileSync(
  new URL("../src/App.jsx", import.meta.url),
  "utf8"
);

const match = source.match(
  /^function buildV51AnalyzeWorkspaceSummary\([^\r\n]*\{[\s\S]*?^\}[ \t]*\r?$/m
);

assert.ok(match, "Analyze workspace builder not found");

const buildAnalyze = runInNewContext(
  `${match[0]}\nbuildV51AnalyzeWorkspaceSummary`,
  {
    defaultProjectSession: {},
    getReportEvidenceContext,
    buildV42ReportContext: () => ({
      reportPath: "General review",
      genreFocus: "General music",
    }),
    buildV42ReportQualityGate: () => ({
      score: 50,
      label: "Report preparation",
    }),
  }
);

test("Analyze workspace agrees with shared technical completion", () => {
  for (const mode of ["draft", "compare"]) {
    for (const draft of states) {
      for (const revised of states) {
        const result = buildAnalyze(
          {}, mode, draft, revised
        );

        const expected = isReportAnalysisComplete(
          mode, draft, revised
        );

        const workspaceReady = [
          "Draft ready",
          "Both versions ready",
        ].includes(result.uploadState);

        assert.equal(workspaceReady, expected);

        assert.equal(
          result.nextAnalyzeAction.includes("continue to the Report tab"),
          expected
        );
      }
    }
  }
});

test("original-only comparison identifies missing revised analysis", () => {
  const result = buildAnalyze(
    {}, "compare", ready, null
  );

  assert.equal(
    result.uploadState,
    "Comparison incomplete"
  );

  assert.match(
    result.nextAnalyzeAction,
    /Complete technical analysis of the revised recording/
  );

  const card = result.analysisCards.find(
    (entry) => entry.label === "Upload State"
  );

  assert.match(
    card.detail,
    /Original analysis is available/
  );
});

test("revision-only comparison identifies missing original analysis", () => {
  const result = buildAnalyze(
    {}, "compare", null, ready
  );

  assert.equal(
    result.uploadState,
    "Comparison incomplete"
  );

  assert.match(
    result.nextAnalyzeAction,
    /Complete technical analysis of the original recording/
  );

  const card = result.analysisCards.find(
    (entry) => entry.label === "Upload State"
  );

  assert.match(
    card.detail,
    /Revised analysis is available/
  );
});

test("draft review ignores unrelated retained revised analysis", () => {
  const result = buildAnalyze(
    {}, "draft", null, ready
  );

  assert.equal(result.uploadState, "Waiting for draft");

  assert.match(
    result.nextAnalyzeAction,
    /original recording/
  );

  assert.doesNotMatch(
    result.nextAnalyzeAction,
    /continue to the Report tab/
  );
});

test("complete analysis still requires producer listening and approval", () => {
  for (const [mode, draft, revised] of [
    ["draft", ready, null],
    ["compare", ready, ready],
  ]) {
    const result = buildAnalyze(
      {}, mode, draft, revised
    );

    assert.match(
      result.nextAnalyzeAction,
      /Producer listening and approval are still required/
    );

    const card = result.analysisCards.find(
      (entry) => entry.label === "Upload State"
    );

    assert.match(
      card.detail,
      /Producer listening and approval remain separate/
    );
  }
});

test("demo provenance cannot substitute for technical analysis", () => {
  for (const mode of ["draft", "compare"]) {
    const result = buildAnalyze(
      { projectOrigin: "demo" },
      mode,
      null,
      null
    );

    assert.match(result.uploadState, /Waiting/);

    assert.doesNotMatch(
      result.nextAnalyzeAction,
      /continue to the Report tab/
    );
  }
});
