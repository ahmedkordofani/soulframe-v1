import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

import {
  getReportEvidenceContext,
} from "../src/report/reportEvidenceContext.js";

import {
  buildV42ReportQualityGate,
  buildV42SmartReportComposer,
} from "../src/report/reportBuilders.js";

import {
  getV54OutputEvidenceStatus,
} from "../src/output/outputEvidenceStatus.js";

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
  null,
  undefined,
  {},
  { status: "Waiting" },
  { status: "Error" },
  ready,
];

const modes = ["draft", "compare"];

const source = readFileSync(
  new URL("../src/App.jsx", import.meta.url),
  "utf8"
);

const match = source.match(
  /^function buildV50ProductDashboardSummary\([^\r\n]*\{[\s\S]*?^\}[ \t]*\r?$/m
);

assert.ok(match, "Dashboard workflow builder not found");

const buildDashboard = runInNewContext(
  `${match[0]}\nbuildV50ProductDashboardSummary`,
  {
    defaultProjectSession: {},
    getReportEvidenceContext,
    buildV42ReportControlCenter: () => ({
      statusLabel: "Review",
      nextMove: "Review evidence",
      recommendedOutput: "Report draft",
    }),
    buildV42ReportContext: () => ({
      reportPath: "General review",
      genreFocus: "General music",
    }),
    buildV42SmartReportComposer: () => ({
      reportTitle: "Report draft",
    }),
  }
);

function getAnalyzeStep(mode, draft, revised, session = {}) {
  const dashboard = buildDashboard(
    session, mode, draft, revised
  );

  return dashboard.workflowSteps.find(
    (step) => step.label === "Analyze Audio"
  );
}

test("dashboard workflow agrees with shared technical readiness", () => {
  for (const reviewMode of modes) {
    for (const draft of states) {
      for (const revised of states) {
        const context = getReportEvidenceContext({
          reviewMode,
          draftAudioAnalysis: draft,
          humanizedAudioAnalysis: revised,
        });

        const step = getAnalyzeStep(
          reviewMode, draft, revised
        );

        assert.ok(step);

        assert.equal(
          step.status,
          context.analysisComplete ? "Ready" : "Waiting"
        );
      }
    }
  }
});

test("one-sided dashboard comparisons identify incomplete evidence", () => {
  for (const [draft, revised] of [
    [ready, null],
    [null, ready],
  ]) {
    const step = getAnalyzeStep(
      "compare", draft, revised
    );

    assert.equal(step.status, "Waiting");

    assert.match(
      step.note,
      /Comparison incomplete/
    );
  }
});

test("demonstration provenance cannot complete technical analysis", () => {
  const step = getAnalyzeStep(
    "compare",
    null,
    null,
    { projectOrigin: "demo" }
  );

  assert.equal(step.status, "Waiting");
});

test("report quality gate follows the shared evidence policy", () => {
  for (const reviewMode of modes) {
    for (const draft of states) {
      for (const revised of states) {
        const context = getReportEvidenceContext({
          reviewMode,
          draftAudioAnalysis: draft,
          humanizedAudioAnalysis: revised,
        });

        const result = buildV42ReportQualityGate(
          undefined, reviewMode, draft, revised
        );

        assert.equal(
          result.analysisComplete,
          context.analysisComplete
        );

        assert.equal(
          result.analysisAvailable,
          context.draftAnalysisReady ||
          context.revisedAnalysisReady
        );

        assert.equal(
          result.producerApprovalRequired,
          true
        );

        assert.equal(
          result.scoreType,
          "report-preparation"
        );
      }
    }
  }
});

test("report composer export preparation follows technical completion", () => {
  const cases = [
    ["draft", null, null, false],
    ["draft", ready, null, true],
    ["draft", null, ready, false],
    ["compare", ready, null, false],
    ["compare", null, ready, false],
    ["compare", ready, ready, true],
  ];

  for (const [mode, draft, revised, complete] of cases) {
    const report = buildV42SmartReportComposer(
      undefined, mode, draft, revised
    );

    assert.ok(
      report.exportReadiness.includes(
        complete
          ? "Required technical analysis complete"
          : "Waiting for required technical analysis"
      )
    );
  }
});

test("dashboard, quality gate and Output agree on completion", () => {
  for (const mode of modes) {
    for (const draft of states) {
      for (const revised of states) {
        const dashboard = getAnalyzeStep(
          mode, draft, revised
        );

        const gate = buildV42ReportQualityGate(
          undefined, mode, draft, revised
        );

        const output = getV54OutputEvidenceStatus(
          mode, draft, revised
        );

        assert.equal(
          dashboard.status === "Ready",
          gate.analysisComplete
        );

        assert.equal(
          gate.analysisComplete,
          !output.needsAnalysis
        );

        assert.equal(
          gate.producerApprovalRequired,
          true
        );
      }
    }
  }
});

test("report preparation scoring formula remains unchanged", () => {
  for (const [mode, draft, revised] of [
    ["draft", null, null],
    ["draft", ready, null],
    ["compare", ready, null],
    ["compare", ready, ready],
  ]) {
    const gate = buildV42ReportQualityGate(
      undefined, mode, draft, revised
    );

    assert.equal(
      gate.score,
      Math.round(
        (gate.passedCount / gate.totalChecks) * 100
      )
    );

    assert.equal(gate.totalChecks, 6);
    assert.equal(gate.producerApprovalRequired, true);
  }
});
