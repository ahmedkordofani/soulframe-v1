import test from "node:test";
import assert from "node:assert/strict";
import { isReportAnalysisComplete, getReportComparisonEvidenceNote, getReportClientSummary } from "../src/report/reportReadiness.js";

const ready = { status: "Ready" };
const queued = { status: "Queued" };

test("no completed analysis cannot qualify", () => {
  assert.equal(isReportAnalysisComplete("draft", null, null), false);
  assert.equal(isReportAnalysisComplete("draft", queued, null), false);
});

test("draft review requires a completed draft analysis", () => {
  assert.equal(isReportAnalysisComplete("draft", ready, null), true);
});

test("comparison requires both analyses", () => {
  assert.equal(isReportAnalysisComplete("compare", ready, null), false);
  assert.equal(isReportAnalysisComplete("compare", ready, queued), false);
  assert.equal(isReportAnalysisComplete("compare", null, ready), false);
  assert.equal(isReportAnalysisComplete("compare", ready, ready), true);
});

test("navigation and report scores do not determine audio readiness", () => {
  assert.equal(isReportAnalysisComplete("draft", null, null), false);
});

test("draft review uses single-draft messaging", () => {
  assert.equal(
    getReportComparisonEvidenceNote("draft", null, null),
    "Single-draft report path."
  );
});

test("comparison without audio shows pending evidence", () => {
  assert.match(
    getReportComparisonEvidenceNote("compare", null, null),
    /evidence pending/
  );
});

test("partial comparison remains pending", () => {
  assert.match(
    getReportComparisonEvidenceNote("compare", ready, null),
    /evidence pending/
  );
});

test("complete comparison still requires producer approval", () => {
  assert.match(
    getReportComparisonEvidenceNote("compare", ready, ready),
    /Producer comparison and approval are still required/
  );
});

test("incomplete draft uses a preliminary client summary", () => {
  const result = getReportClientSummary("draft", null, null, "I reviewed the track.");
  assert.match(result, /preliminary draft report preview/i);
  assert.doesNotMatch(result, /I reviewed the track/);
});

test("comparison without audio does not claim a completed review", () => {
  const result = getReportClientSummary("compare", null, null, "I reviewed the track.");
  assert.match(result, /Before \/ After report preview/);
  assert.match(result, /not yet complete/);
  assert.doesNotMatch(result, /I reviewed the track/);
});

test("partially analysed comparison remains preliminary", () => {
  const result = getReportClientSummary("compare", ready, null, "I reviewed the track.");
  assert.match(result, /preliminary/);
});

test("completed analyses preserve the existing client summary", () => {
  const original = "Producer-reviewed client summary.";
  assert.equal(getReportClientSummary("draft", ready, null, original), original);
  assert.equal(getReportClientSummary("compare", ready, ready, original), original);
});
