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

import {
  buildProducerWorkflowGuidance,
} from "../src/listening/producerWorkflowGuidance.js";

import {
  getV54OutputEvidenceStatus,
} from "../src/output/outputEvidenceStatus.js";

const silent = {
  status: "Silent recording",
  peak: 0,
};

const ready = {
  status: "Ready",
  peak: 0.5,
};

function context(reviewMode, original, revised = null) {
  return getReportEvidenceContext({
    reviewMode,
    draftAudioAnalysis: original,
    humanizedAudioAnalysis: revised,
  });
}

test("digital silence is distinct from unavailable analysis", () => {
  const missing = context("draft", null);
  const measured = context("draft", silent);

  assert.equal(missing.recordingIntegrityBlocked, false);
  assert.equal(missing.recordingIntegrityNote, null);

  assert.equal(measured.draftRecordingSilent, true);
  assert.equal(measured.recordingIntegrityBlocked, true);
  assert.match(measured.recordingIntegrityNote, /original.*silent/i);

  assert.equal(measured.analysisComplete, false);
  assert.equal(measured.includeDemoContent, false);
});

test("comparison integrity identifies the affected recording", () => {
  const cases = [
    [silent, ready, /original decoded recording is silent/i],
    [ready, silent, /revised decoded recording is silent/i],
    [silent, silent, /both decoded recordings are silent/i],
    [null, silent, /revised decoded recording is silent/i],
    [silent, null, /original decoded recording is silent/i],
  ];

  for (const [original, revised, expected] of cases) {
    const evidence = context("compare", original, revised);

    assert.equal(evidence.recordingIntegrityBlocked, true);
    assert.equal(evidence.analysisComplete, false);
    assert.match(evidence.recordingIntegrityNote, expected);

    assert.equal(
      isReportAnalysisComplete("compare", original, revised),
      false
    );

    const note = getReportComparisonEvidenceNote(
      "compare", original, revised
    );

    assert.match(note, /comparison withheld/i);
    assert.match(note, expected);
  }
});

test("inactive revised audio cannot block draft review", () => {
  const evidence = context("draft", ready, silent);

  assert.equal(evidence.revisedRecordingSilent, false);
  assert.equal(evidence.recordingIntegrityBlocked, false);
  assert.equal(evidence.analysisComplete, true);
});

test("producer guidance prioritizes source integrity without changing recorded evidence", () => {
  const cases = [
    ["draft", silent, null, ["check-original-integrity"]],
    ["compare", ready, silent, ["check-revised-integrity"]],
    ["compare", silent, silent, [
      "check-original-integrity",
      "check-revised-integrity",
    ]],
  ];

  for (const [reviewMode, original, revised, expected] of cases) {
    const result = buildProducerWorkflowGuidance({
      reviewMode,
      draftAudioAnalysis: original,
      humanizedAudioAnalysis: revised,
    });

    assert.equal(result.recordingIntegrityBlocked, true);
    assert.equal(result.producerApprovalRequired, true);
    assert.ok(result.summary);

    assert.deepEqual(
      result.recommendations.map((item) => item.id),
      [...expected, "producer-approval"]
    );
  }
});

test("silent recording report and output guidance withholds delivery preparation", () => {
  const cases = [
    ["draft", silent, null],
    ["compare", silent, ready],
    ["compare", ready, silent],
    ["compare", silent, silent],
  ];

  for (const [reviewMode, original, revised] of cases) {
    const summary = getReportClientSummary(
      reviewMode, original, revised, "Completed assessment"
    );

    assert.match(summary, /silent/i);
    assert.match(summary, /withheld/i);
    assert.match(summary, /approval/i);
    assert.doesNotMatch(summary, /Completed assessment/);

    const output = getV54OutputEvidenceStatus(
      reviewMode, original, revised
    );

    assert.equal(output.label, "Recording integrity issue");
    assert.equal(output.needsAnalysis, true);
    assert.match(output.description, /silent/i);
    assert.match(output.description, /incomplete/i);
  }
});

test("non-silent low-level audio and ordinary evidence retain existing readiness", () => {
  const quiet = { status: "Ready", peak: 0.00003 };

  assert.equal(context("draft", quiet).analysisComplete, true);
  assert.equal(context("draft", quiet).recordingIntegrityBlocked, false);

  assert.equal(
    context("compare", ready, ready).analysisComplete,
    true
  );

  assert.equal(
    getV54OutputEvidenceStatus("compare", ready, ready).needsAnalysis,
    false
  );

  assert.equal(
    context("compare", ready, null).analysisState,
    "partial"
  );

  assert.equal(
    context("draft", null).analysisState,
    "waiting"
  );

  assert.equal(
    getReportClientSummary("draft", ready, null, "Existing summary"),
    "Existing summary"
  );
});
