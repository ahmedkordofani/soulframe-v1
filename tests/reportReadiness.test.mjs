import test from "node:test";
import assert from "node:assert/strict";
import { isReportAnalysisComplete, getReportComparisonEvidenceNote } from "../src/report/reportReadiness.js";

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
