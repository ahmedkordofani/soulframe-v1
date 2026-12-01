import { getReportEvidenceContext } from "../src/report/reportEvidenceContext.js";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const source = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
const start = source.indexOf("function buildFullReportText(");
const end = source.indexOf("function makeSafeFileName(", start);

assert.ok(start >= 0 && end > start);

const builder = runInNewContext(
  `${source.slice(start, end)}\nbuildFullReportText`,
  {
    getReportEvidenceContext,
    buildClientUpdate: () => "Producer review and approval required.",
    DEMO_REPORT_DISCLOSURE: "Illustrative demo assessment.",
    getSessionValue: (session, key) => session[key] || "Not specified",
    buildAudioFactRows: () => [],
    buildBeforeAfterComparison: () => [],
    buildActionPlanForTone: () => [],
    buildArtifactClues: () => [],
    buildSectionReviewNotes: () => [],
    buildListeningFocusItems: () => [],
    buildDeliveryChecklist: () => [],
    getTechnicalReadinessScore: () => 70,
    getHumanizationPriorityScore: () => 52,
    getHumanizationPriorityLabel: () => "Review",
    getHumanizationPriorityNote: () => "Producer verification required.",
    getHumanizationDelta: () => [],
  }
);

function exportReport(reportTone, draftAudioAnalysis = null) {
  return builder({
    report: {
      verdict: "Demo verdict",
      score: 79,
      summary: "Demo summary",
      priorities: [],
      issues: [],
    },
    reviewMode: "draft",
    projectSession: {
      projectName: "Test Track",
      clientName: "Test Client",
    },
    draftAudioMetadata: null,
    humanizedAudioMetadata: null,
    draftAudioAnalysis,
    humanizedAudioAnalysis: null,
    clientUpdate: "",
    reportTone,
  });
}

test("pending client report does not assign a priority score", () => {
  const text = exportReport("client");

  assert.match(text, /Not assessed - audio analysis required/);
  assert.doesNotMatch(text, /52\/100/);
});

test("pending producer report does not assign a priority score", () => {
  const text = exportReport("producer", { status: "Unavailable" });

  assert.match(text, /Not assessed - audio analysis required/);
  assert.doesNotMatch(text, /52\/100/);
});

test("completed analysis retains the labelled heuristic", () => {
  const text = exportReport("producer", { status: "Ready" });

  assert.match(text, /HUMANIZATION REVIEW PRIORITY \(HEURISTIC\)/);
  assert.match(text, /52\/100 - Review/);
  assert.match(text, /not an automated musical authenticity score/);
});