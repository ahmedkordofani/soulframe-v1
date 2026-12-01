import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

import {
  getReportEvidenceContext,
} from "../src/report/reportEvidenceContext.js";

import {
  getProductionSnapshotStatus,
  buildProductionRevisionTimeline,
} from "../src/report/reportWorkflowEvidence.js";

const ready = { status: "Ready" };

function context(overrides = {}) {
  return getReportEvidenceContext({
    projectSession: { projectOrigin: "project" },
    ...overrides,
  });
}

test("empty project snapshots cannot claim delivery readiness", () => {
  const snapshot = getProductionSnapshotStatus(context());

  assert.equal(snapshot.label, "Technical Review");
  assert.equal(snapshot.value, "Awaiting analysis");
  assert.match(snapshot.note, /No completed technical assessment/);
});

test("partial comparisons remain incomplete in project snapshots", () => {
  for (const audio of [
    { draftAudioAnalysis: ready },
    { humanizedAudioAnalysis: ready },
  ]) {
    const snapshot = getProductionSnapshotStatus(context({
      reviewMode: "compare",
      ...audio,
    }));

    assert.equal(snapshot.value, "Comparison incomplete");
    assert.match(snapshot.note, /Both recordings require/);
  }
});

test("completed technical analysis does not establish delivery approval", () => {
  const snapshot = getProductionSnapshotStatus(context({
    reviewMode: "compare",
    draftAudioAnalysis: ready,
    humanizedAudioAnalysis: ready,
  }));

  assert.equal(snapshot.value, "Analysis available");
  assert.match(snapshot.note, /delivery approval are still required/);
});

test("draft snapshots ignore retained revised analysis", () => {
  const snapshot = getProductionSnapshotStatus(context({
    reviewMode: "draft",
    humanizedAudioAnalysis: ready,
  }));

  assert.equal(snapshot.value, "Awaiting analysis");
});

test("comparison mode alone does not complete any roadmap stage", () => {
  const timeline = buildProductionRevisionTimeline(context({
    reviewMode: "compare",
  }));

  assert.equal(timeline.length, 4);
  assert.equal(timeline[0].status, "Awaiting analysis");
  assert.equal(timeline[1].status, "Awaiting analysis");
  assert.equal(timeline[2].status, "Pending producer review");
  assert.equal(timeline[3].status, "Approval required");

  assert.ok(timeline.every(
    (step) => step.status !== "Complete"
  ));
});

test("partial roadmaps identify incomplete technical comparison", () => {
  for (const audio of [
    { draftAudioAnalysis: ready },
    { humanizedAudioAnalysis: ready },
  ]) {
    const timeline = buildProductionRevisionTimeline(context({
      reviewMode: "compare",
      ...audio,
    }));

    assert.match(
      timeline[1].focus,
      /Complete technical analysis of both recordings/
    );

    assert.equal(timeline[3].status, "Approval required");
  }
});

test("complete technical comparisons still require listening verification", () => {
  const timeline = buildProductionRevisionTimeline(context({
    reviewMode: "compare",
    draftAudioAnalysis: ready,
    humanizedAudioAnalysis: ready,
  }));

  assert.equal(timeline[0].status, "Analysis available");

  assert.equal(
    timeline[1].status,
    "Listening verification required"
  );

  assert.match(timeline[1].focus, /actual listening outcome/);
  assert.equal(timeline[3].status, "Approval required");
});

const app = readFileSync(
  new URL("../src/App.jsx", import.meta.url),
  "utf8"
);

const demo = readFileSync(
  new URL("../src/demo/ClassicDemo.jsx", import.meta.url),
  "utf8"
);

test("timeline builder preserves explicit demos without leaking sample priorities into production", () => {
  const match = app.match(
    /^function buildRevisionTimeline\([\s\S]*?^\}[ \t]*\r?$/m
  );

  assert.ok(match);

  let scoreCalls = 0;

  const buildTimeline = runInNewContext(
    `${match[0]}\nbuildRevisionTimeline`,
    {
      getReportEvidenceContext,
      buildProductionRevisionTimeline,
      getDeliveryReadiness: () => {
        scoreCalls++;
        return "Illustrative readiness";
      },
    }
  );

  const report = {
    score: 84,
    priorities: [
      "PRIVATE_DEMO_PRIORITY",
      "Example refinement",
      "Example polish",
    ],
  };

  const production = buildTimeline(
    "compare",
    report,
    context({ reviewMode: "compare" })
  );

  assert.doesNotMatch(
    JSON.stringify(production),
    /PRIVATE_DEMO_PRIORITY|Illustrative readiness/
  );

  const legacy = buildTimeline("compare", report);

  assert.doesNotMatch(
    JSON.stringify(legacy),
    /PRIVATE_DEMO_PRIORITY|Illustrative readiness/
  );

  assert.equal(scoreCalls, 0);

  const illustrative = buildTimeline(
    "compare",
    report,
    context({
      reviewMode: "compare",
      projectSession: { projectOrigin: "demo" },
    })
  );

  assert.match(
    JSON.stringify(illustrative),
    /PRIVATE_DEMO_PRIORITY/
  );

  assert.equal(scoreCalls, 1);
});

test("Classic workspace connects snapshot and roadmap to full audio context", () => {
  for (const component of [
    "ProjectSnapshot",
    "RevisionTimeline",
  ]) {
    const caller = demo.match(
      new RegExp(`<${component}\\s+[^\\n]*?\\/>`)
    );

    assert.ok(caller, component);

    for (const prop of [
      "projectSession",
      "reviewMode",
      "draftAudioMetadata",
      "humanizedAudioMetadata",
      "draftAudioAnalysis",
      "humanizedAudioAnalysis",
    ]) {
      assert.ok(
        caller[0].includes(`${prop}={${prop}}`),
        `${component}: ${prop}`
      );
    }
  }

  assert.match(
    demo,
    /evidenceContext\.includeDemoContent\s*\?\s*\{ label: "Delivery Readiness \(Demo\)"/
  );

  assert.match(
    demo,
    /:\s*getProductionSnapshotStatus\(evidenceContext\)/
  );

  assert.match(
    demo,
    /buildRevisionTimeline\(reviewMode, selectedReport, evidenceContext\)/
  );

  assert.match(demo, /Revision Roadmap/);
  assert.match(demo, /not a record of completed work/);
});
