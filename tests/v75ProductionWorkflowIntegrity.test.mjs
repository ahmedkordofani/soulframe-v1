import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  getReportEvidenceContext,
} from "../src/report/reportEvidenceContext.js";

import {
  buildProductionWorkflowSteps,
  buildProductionRevisionPriorities,
  getProductionSnapshotStatus,
  buildProductionRevisionTimeline,
} from "../src/report/reportWorkflowEvidence.js";

const source = readFileSync(
  new URL("../src/App.jsx", import.meta.url),
  "utf8"
).replace(/\r\n/g, "\n");

const match = source.match(
  /^function buildRevisionChecklistItems\([\s\S]*?^\}(?=\n|$)/m
);

assert.ok(match, "Revision checklist builder must exist");

const buildRevisionChecklistItems = new Function(
  match[0] + "\nreturn buildRevisionChecklistItems;"
)();

const silent = {
  status: "Silent recording",
  peak: 0,
};

const ready = {
  status: "Ready",
  peak: 0.25,
  brightness: "Dark / Warm",
  textureStability: "Unstable / Busy",
  dynamics: "Compressed",
  clippingRisk: "Medium",
};

function evidence(reviewMode, original, revised = null) {
  return getReportEvidenceContext({
    reviewMode,
    draftAudioAnalysis: original,
    humanizedAudioAnalysis: revised,
  });
}

const blockedCases = [
  ["draft", silent, null],
  ["compare", silent, ready],
  ["compare", ready, silent],
  ["compare", silent, silent],
  ["compare", null, silent],
];

test("production workflow identifies the affected silent recordings", () => {
  for (const [mode, original, revised] of blockedCases) {
    const context = evidence(mode, original, revised);
    const steps = buildProductionWorkflowSteps(context);

    assert.equal(steps.length, 4);

    if (context.draftRecordingSilent) {
      assert.equal(
        steps[0].status,
        "Recording integrity issue"
      );

      assert.match(steps[0].output, /source file/i);
    }

    if (context.revisedRecordingSilent) {
      assert.equal(
        steps[1].status,
        "Recording integrity issue"
      );

      assert.match(steps[1].output, /source file/i);
    }

    assert.equal(steps[3].status, "On hold");

    assert.doesNotMatch(
      JSON.stringify(steps),
      /Upload and analyze the original recording/
    );
  }
});

test("revision priorities address integrity before musical revisions", () => {
  for (const [mode, original, revised] of blockedCases) {
    const context = evidence(mode, original, revised);
    const priorities =
      buildProductionRevisionPriorities(context);

    assert.equal(
      priorities[0],
      context.recordingIntegrityNote
    );

    assert.match(priorities.join(" "), /withhold musical assessment/i);
    assert.match(priorities.join(" "), /approval/i);
  }
});

test("production snapshot distinguishes silence from awaiting analysis", () => {
  for (const [mode, original, revised] of blockedCases) {
    const context = evidence(mode, original, revised);
    const snapshot = getProductionSnapshotStatus(context);

    assert.equal(snapshot.value, "Recording integrity issue");
    assert.equal(snapshot.note, context.recordingIntegrityNote);
  }

  assert.equal(
    getProductionSnapshotStatus(
      evidence("draft", null)
    ).value,
    "Awaiting analysis"
  );
});

test("revision timeline withholds refinement and final delivery preparation", () => {
  for (const [mode, original, revised] of blockedCases) {
    const context = evidence(mode, original, revised);
    const timeline = buildProductionRevisionTimeline(context);

    assert.equal(timeline.length, 4);
    assert.equal(timeline[2].status, "On hold");
    assert.equal(timeline[3].status, "Approval required");
    assert.match(timeline[3].focus, /withheld/i);

    if (context.draftRecordingSilent) {
      assert.equal(
        timeline[0].status,
        "Recording integrity issue"
      );
    }

    if (context.revisedRecordingSilent) {
      assert.equal(
        timeline[1].status,
        "Recording integrity issue"
      );
    }
  }
});

test("revision checklist suppresses musical tasks for blocked comparisons", () => {
  for (const [mode, original, revised] of blockedCases) {
    const context = evidence(mode, original, revised);

    const items = buildRevisionChecklistItems(
      null,
      ready,
      mode,
      context
    );

    assert.equal(items[0].status, "Recording Integrity");
    assert.equal(items[0].label, context.recordingIntegrityNote);

    assert.deepEqual(
      items.map((item) => item.status),
      [
        "Recording Integrity",
        "Technical Review",
        "On Hold",
        "Approval Required",
      ]
    );

    assert.doesNotMatch(
      JSON.stringify(items),
      /Tone Check|Texture Check|Dynamics Check|Headroom Check/
    );
  }
});

test("ordinary and incomplete non-silent workflows retain existing behaviour", () => {
  const complete = evidence("compare", ready, ready);
  const partial = evidence("compare", ready, null);

  assert.equal(
    getProductionSnapshotStatus(complete).value,
    "Analysis available"
  );

  assert.equal(
    getProductionSnapshotStatus(partial).value,
    "Comparison incomplete"
  );

  const items = buildRevisionChecklistItems(
    null, ready, "compare", complete
  );

  assert.ok(items.some((item) => item.status === "Texture Check"));
  assert.ok(items.some((item) => item.status === "Dynamics Check"));

  const draft = evidence("draft", ready, silent);

  assert.equal(draft.recordingIntegrityBlocked, false);

  assert.equal(
    buildProductionWorkflowSteps(draft)[0].status,
    "Analysis available"
  );
});
