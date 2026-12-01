import test from "node:test";
import assert from "node:assert/strict";

import {
  buildV42ReportQualityGate,
  buildV42ReportQualityGateText,
} from "../src/report/reportBuilders.js";

const ready = {
  status: "Ready",
  peakDb: "-1.6 dB",
  brightness: "Balanced",
  textureStability: "Stable",
  dynamics: "Moderate",
  clippingRisk: "Low",
  sampleRate: 48000,
  channels: 2,
};

function gate(
  reviewMode = "compare",
  draftAnalysis = null,
  revisedAnalysis = null,
  projectSession = undefined
) {
  return buildV42ReportQualityGate(
    projectSession,
    reviewMode,
    draftAnalysis,
    revisedAnalysis
  );
}

function check(result, label) {
  const item = result.checks.find(
    (entry) => entry.label === label
  );

  assert.ok(item, label);

  return item;
}

test("missing analysis cannot establish report readiness", () => {
  const result = gate();

  assert.equal(result.analysisAvailable, false);
  assert.equal(result.analysisComplete, false);
  assert.equal(result.label, "Awaiting analysis");
  assert.equal(result.producerApprovalRequired, true);

  assert.equal(
    check(result, "Analysis available").passed,
    false
  );
});

test("one-sided comparisons remain incomplete", () => {
  for (const [draft, revised] of [
    [ready, null],
    [null, ready],
    [ready, { status: "Waiting" }],
    [{ status: "Error" }, ready],
  ]) {
    const result = gate("compare", draft, revised);

    assert.equal(result.analysisAvailable, true);
    assert.equal(result.analysisComplete, false);
    assert.equal(result.label, "Analysis incomplete");

    assert.equal(
      check(
        result,
        "Before/after analysis complete or not required"
      ).passed,
      false
    );

    assert.equal(result.producerApprovalRequired, true);
  }
});

test("both ready recordings satisfy the technical comparison check", () => {
  const result = gate("compare", ready, ready);

  assert.equal(result.analysisAvailable, true);
  assert.equal(result.analysisComplete, true);

  assert.equal(
    check(
      result,
      "Before/after analysis complete or not required"
    ).passed,
    true
  );

  assert.equal(result.producerApprovalRequired, true);
});

test("draft review only requires completed original analysis", () => {
  const complete = gate("draft", ready, null);

  assert.equal(complete.analysisComplete, true);

  const revisedOnly = gate("draft", null, ready);

  assert.equal(revisedOnly.analysisAvailable, false);
  assert.equal(revisedOnly.analysisComplete, false);
  assert.equal(revisedOnly.label, "Awaiting analysis");
});

test("report preparation scoring does not establish musical approval", () => {
  for (const result of [
    gate(),
    gate("compare", ready, null),
    gate("compare", ready, ready),
    gate("draft", ready),
  ]) {
    assert.equal(result.scoreType, "report-preparation");

    assert.equal(
      result.score,
      Math.round(
        (result.passedCount / result.totalChecks) * 100
      )
    );

    assert.equal(result.totalChecks, 6);
    assert.equal(result.producerApprovalRequired, true);

    assert.doesNotMatch(
      result.label,
      /^Client-ready$|^Producer-ready$/
    );

    assert.match(
      result.recommendation,
      /not a musical quality assessment or delivery approval/
    );

    assert.match(
      result.recommendation,
      /Producer listening and approval are required/
    );

    check(result, "Client summary draft available");
  }
});

test("quality gate exports identify the score as preparation only", () => {
  const output = buildV42ReportQualityGateText(
    undefined,
    "compare",
    ready,
    ready
  );

  assert.match(
    output,
    /Score: \d+\/100 \(report preparation checks only\)/
  );

  assert.match(
    output,
    /Producer listening and approval are required/
  );

  assert.doesNotMatch(
    output,
    /Status: Client-ready/
  );
});
