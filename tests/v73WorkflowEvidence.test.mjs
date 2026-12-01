import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  getReportEvidenceContext,
} from "../src/report/reportEvidenceContext.js";

import {
  buildProductionWorkflowSteps,
  buildProductionRevisionPriorities,
} from "../src/report/reportWorkflowEvidence.js";

const ready = { status: "Ready" };

function context(overrides = {}) {
  return getReportEvidenceContext({
    projectSession: { projectOrigin: "project" },
    ...overrides,
  });
}

test("empty production workflows do not claim completed analysis", () => {
  const steps = buildProductionWorkflowSteps(context());

  assert.equal(steps.length, 4);
  assert.equal(steps[0].status, "Awaiting analysis");
  assert.equal(steps[1].status, "Next");
  assert.equal(steps[2].status, "Approval required");
  assert.equal(steps[3].status, "Producer review required");
});

test("draft analysis is distinguished from musical verification", () => {
  const steps = buildProductionWorkflowSteps(context({
    draftAudioAnalysis: ready,
  }));

  assert.equal(steps[0].status, "Analysis available");
  assert.match(steps[0].output, /confirm listening observations/);
  assert.equal(steps[1].status, "Next");
});

test("comparison mode alone does not imply completed work", () => {
  const steps = buildProductionWorkflowSteps(context({
    reviewMode: "compare",
  }));

  assert.equal(steps[0].status, "Awaiting analysis");
  assert.equal(steps[1].status, "Awaiting analysis");

  assert.doesNotMatch(
    JSON.stringify(steps),
    /Improvements detected|Synthetic issues mapped/
  );
});

test("partial comparison workflows identify missing analysis", () => {
  for (const audio of [
    { draftAudioAnalysis: ready },
    { humanizedAudioAnalysis: ready },
  ]) {
    const steps = buildProductionWorkflowSteps(context({
      reviewMode: "compare",
      ...audio,
    }));

    assert.match(steps[1].output, /Complete analysis of both recordings/);
    assert.equal(steps[2].status, "Approval required");
  }
});

test("complete technical comparisons still require listening", () => {
  const steps = buildProductionWorkflowSteps(context({
    reviewMode: "compare",
    draftAudioAnalysis: ready,
    humanizedAudioAnalysis: ready,
  }));

  assert.equal(steps[0].status, "Analysis available");
  assert.equal(steps[1].status, "Analysis available");
  assert.match(steps[1].output, /Compare both recordings by listening/);
  assert.match(steps[1].output, /not automatically established/);
});

test("pending revision plans identify required audio analysis", () => {
  const plan = buildProductionRevisionPriorities(context({
    reviewMode: "compare",
  }));

  const text = plan.join("\n");

  assert.match(text, /analysis of the original recording/);
  assert.match(text, /analysis of the revised recording/);
  assert.match(text, /conclusions pending/);
  assert.match(text, /approve any client-facing update/);
});

test("complete comparison plans prioritize producer verification", () => {
  const plan = buildProductionRevisionPriorities(context({
    reviewMode: "compare",
    draftAudioAnalysis: ready,
    humanizedAudioAnalysis: ready,
  }));

  const text = plan.join("\n");

  assert.match(text, /document verified revision outcomes/);
  assert.doesNotMatch(text, /Complete technical analysis/);
  assert.doesNotMatch(text, /Highest impact on perceived human realism/);
});

test("draft plans ignore retained revised analysis", () => {
  const plan = buildProductionRevisionPriorities(context({
    draftAudioAnalysis: ready,
    humanizedAudioAnalysis: ready,
  }));

  assert.match(plan.join("\n"), /producer-confirmed listening evidence/);
  assert.doesNotMatch(plan.join("\n"), /Compare both recordings/);
});

test("production workflow guidance never includes private input data", () => {
  const evidence = context({
    projectSession: {
      projectOrigin: "project",
      producerNotes: "PRIVATE_PRODUCER_NOTE",
    },
    draftAudioMetadata: {
      name: "PRIVATE_RECORDING",
      sha256: "a".repeat(64),
    },
    draftAudioAnalysis: ready,
  });

  const output = JSON.stringify([
    buildProductionWorkflowSteps(evidence),
    buildProductionRevisionPriorities(evidence),
  ]);

  assert.doesNotMatch(output, /PRIVATE_|sha256|a{64}/);
});

test("both workspace callers supply project and audio context", () => {
  for (const file of [
    "../src/App.jsx",
    "../src/demo/ClassicDemo.jsx",
  ]) {
    const source = readFileSync(
      new URL(file, import.meta.url),
      "utf8"
    );

    for (const component of ["ProjectWorkflow", "RevisionPlan"]) {
      const match = source.match(
        new RegExp(`<${component}\\s+[^\\n]*?\\/>`)
      );

      assert.ok(match, `${file}: ${component}`);

      for (const prop of [
        "projectSession",
        "draftAudioMetadata",
        "humanizedAudioMetadata",
        "draftAudioAnalysis",
        "humanizedAudioAnalysis",
      ]) {
        assert.ok(match[0].includes(`${prop}={${prop}}`), prop);
      }
    }
  }
});

test("illustrative workflow priorities remain behind the demo condition", () => {
  const source = readFileSync(
    new URL("../src/App.jsx", import.meta.url),
    "utf8"
  );

  assert.match(
    source,
    /const steps = evidenceContext\.includeDemoContent \? \[[\s\S]*?\] : buildProductionWorkflowSteps\(evidenceContext\)/
  );

  assert.match(
    source,
    /const priorities = evidenceContext\.includeDemoContent\s*\? selectedReport\.priorities\s*: buildProductionRevisionPriorities\(evidenceContext\)/
  );
});
