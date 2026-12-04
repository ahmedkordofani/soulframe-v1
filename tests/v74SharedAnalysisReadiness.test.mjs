import test from "node:test";
import assert from "node:assert/strict";

import {
  getReportEvidenceContext,
} from "../src/report/reportEvidenceContext.js";

import {
  isReportAnalysisComplete,
  getReportComparisonEvidenceNote,
  getReportClientSummary,
} from "../src/report/reportReadiness.js";

const ready = Object.freeze({ status: "Ready" });

const analysisStates = [
  undefined,
  null,
  {},
  { status: "Waiting" },
  { status: "Pending" },
  { status: "Analyzing" },
  { status: "Error" },
  { status: "Unavailable" },
  { status: "ready" },
  ready,
];

test("shared readiness preserves the original decision contract", () => {
  const modes = [
    "draft",
    "compare",
    undefined,
    null,
    "unknown",
  ];

  for (const reviewMode of modes) {
    for (const draftAnalysis of analysisStates) {
      for (const humanizedAnalysis of analysisStates) {
        const expected =
          draftAnalysis?.status === "Ready" &&
          (
            reviewMode !== "compare" ||
            humanizedAnalysis?.status === "Ready"
          );

        const actual = isReportAnalysisComplete(
          reviewMode,
          draftAnalysis,
          humanizedAnalysis
        );

        assert.equal(actual, expected);
      }
    }
  }
});

test("report readiness agrees with the shared evidence context", () => {
  for (const reviewMode of ["draft", "compare"]) {
    for (const draftAudioAnalysis of analysisStates) {
      for (const humanizedAudioAnalysis of analysisStates) {
        const context = getReportEvidenceContext({
          reviewMode,
          draftAudioAnalysis,
          humanizedAudioAnalysis,
        });

        assert.equal(
          isReportAnalysisComplete(
            reviewMode,
            draftAudioAnalysis,
            humanizedAudioAnalysis
          ),
          context.analysisComplete
        );
      }
    }
  }
});

test("comparison readiness preserves waiting and partial states", () => {
  const combinations = [
    [null, null, "waiting"],
    [ready, null, "partial"],
    [null, ready, "partial"],
    [ready, ready, "complete"],
  ];

  for (const [draft, revised, expected] of combinations) {
    const context = getReportEvidenceContext({
      reviewMode: "compare",
      draftAudioAnalysis: draft,
      humanizedAudioAnalysis: revised,
    });

    assert.equal(context.analysisState, expected);

    assert.equal(
      isReportAnalysisComplete("compare", draft, revised),
      expected === "complete"
    );
  }
});

test("draft readiness ignores retained revised analysis", () => {
  assert.equal(
    isReportAnalysisComplete("draft", null, ready),
    false
  );

  assert.equal(
    isReportAnalysisComplete("draft", ready, null),
    true
  );
});

test("comparison guidance retains producer approval boundaries", () => {
  assert.match(
    getReportComparisonEvidenceNote("compare", ready, null),
    /evidence pending/i
  );

  assert.match(
    getReportComparisonEvidenceNote("compare", ready, ready),
    /producer comparison and approval are still required/i
  );
});

test("client summaries cannot bypass incomplete analysis", () => {
  const completedSummary = "Completed technical report preview";

  assert.notEqual(
    getReportClientSummary(
      "compare", ready, null, completedSummary
    ),
    completedSummary
  );

  assert.notEqual(
    getReportClientSummary(
      "draft", null, ready, completedSummary
    ),
    completedSummary
  );

  assert.equal(
    getReportClientSummary(
      "compare", ready, ready, completedSummary
    ),
    completedSummary
  );
});

test("technical readiness does not depend on producer notes or provenance", () => {
  for (const projectOrigin of ["demo", "project", "unknown"]) {
    const projectSession = Object.freeze({
      projectOrigin,
      producerNotes: "PRIVATE_TEST_MARKER",
    });

    const context = getReportEvidenceContext({
      projectSession,
      reviewMode: "compare",
      draftAudioAnalysis: ready,
      humanizedAudioAnalysis: ready,
    });

    assert.equal(context.analysisComplete, true);
    assert.equal(context.includeDemoContent, false);

    assert.doesNotMatch(
      JSON.stringify(context),
      /PRIVATE_TEST_MARKER/
    );
  }
});
