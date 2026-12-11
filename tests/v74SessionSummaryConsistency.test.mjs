import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  getReportEvidenceContext,
} from "../src/report/reportEvidenceContext.js";

const source = readFileSync(
  new URL("../src/App.jsx", import.meta.url),
  "utf8"
);

function getFunction(name) {
  const pattern = new RegExp(
    "^function " + name +
    "\\([^\\r\\n]*\\{[\\s\\S]*?^\\}[ \\t]*\\r?$",
    "m"
  );

  const match = source.match(pattern);
  assert.ok(match, `${name} not found`);
  return match[0];
}

const helper = getFunction("getSessionSummaryExportStatus");
const summaryBuilder = getFunction("buildSessionSummaryText");
const summaryCard = getFunction("SessionSummaryCard");

const getStatus = new Function(
  "getReportEvidenceContext",
  `${helper}\nreturn getSessionSummaryExportStatus;`
)(getReportEvidenceContext);

const ready = { status: "Ready" };
const waiting = { status: "Waiting" };
const failed = { status: "Error" };

const completeStatus =
  "Technical analysis complete; producer approval required";

test("Session Summary waits when no required analysis is complete", () => {
  for (const mode of ["draft", "compare"]) {
    for (const draft of [null, waiting, failed]) {
      for (const revised of [null, waiting, failed]) {
        assert.equal(
          getStatus(mode, draft, revised),
          "Awaiting technical analysis"
        );
      }
    }
  }
});

test("either one-sided comparison remains incomplete", () => {
  for (const incomplete of [null, waiting, failed]) {
    assert.equal(
      getStatus("compare", ready, incomplete),
      "Comparison incomplete"
    );

    assert.equal(
      getStatus("compare", incomplete, ready),
      "Comparison incomplete"
    );
  }
});

test("completed comparison requires independent producer approval", () => {
  assert.equal(
    getStatus("compare", ready, ready),
    completeStatus
  );
});

test("draft review requires original analysis only", () => {
  for (const revised of [null, waiting, ready, failed]) {
    assert.equal(
      getStatus("draft", ready, revised),
      completeStatus
    );
  }

  assert.equal(
    getStatus("draft", null, ready),
    "Awaiting technical analysis"
  );
});

test("Session Summary card and clipboard share the same status helper", () => {
  for (const implementation of [summaryBuilder, summaryCard]) {
    assert.match(
      implementation,
      /const exportStatus = getSessionSummaryExportStatus\(\s*reviewMode, draftAnalysis, humanizedAnalysis\s*\);/
    );

    assert.doesNotMatch(
      implementation,
      /Ready for report\/export/
    );
  }

  assert.match(
    summaryCard,
    /label: "Export Status", value: exportStatus/
  );

  assert.match(
    summaryCard,
    /navigator\.clipboard\.writeText\(buildSessionSummaryText\(/
  );
});

test("copied summary reports accurate project-level readiness", () => {

  const createSessionSummaryEvaluator = (...args) =>
    new Function("getReportEvidenceContext", ...args)
      .bind(null, getReportEvidenceContext);

  const buildSummary = createSessionSummaryEvaluator(
    "getSessionSummaryExportStatus",
    "getTechnicalReadinessScore",
    "getHumanizationPriorityScore",
    "getHumanizationPriorityLabel",
    "buildHumanizationActionPlan",
    `return (${summaryBuilder});`
  )(
    getStatus,
    () => 95,
    () => 39,
    () => "Low Priority",
    () => []
  );

  const project = {
    projectName: "Consistency Test",
    clientName: "Test Client",
  };

  for (const [mode, draft, revised, expected] of [
    ["compare", null, null, "Awaiting technical analysis"],
    ["compare", ready, null, "Comparison incomplete"],
    ["compare", null, ready, "Comparison incomplete"],
    ["compare", ready, ready, completeStatus],
    ["draft", ready, null, completeStatus],
    ["draft", null, ready, "Awaiting technical analysis"],
  ]) {
    const summary = buildSummary(
      project, draft, revised, mode, "Standard"
    );

    assert.ok(
      summary.includes(`Export Status: ${expected}`)
    );

    assert.match(
      summary,
      /SOULFRAME SESSION SUMMARY/
    );

    assert.doesNotMatch(
      summary,
      /Ready for report\/export/
    );
  }
});
