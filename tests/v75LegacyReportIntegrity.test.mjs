import test from "node:test";
import assert from "node:assert/strict";
import * as report from "../src/report/reportBuilders.js";

const session = {
  projectName: "Controlled integrity review",
  projectOrigin: "project",
  trackType: "AI-generated song",
  clientName: "Test client",
};

const silent = {
  status: "Silent recording",
  peak: 0,
};

const ready = {
  status: "Ready",
  peak: 0.25,
  peakDb: "-12.0 dB",
  sampleRate: 44100,
  channels: 2,
  brightness: "Dark / Warm",
  textureStability: "Unstable / Busy",
  dynamics: "Compressed",
  clippingRisk: "Medium",
};

const blockedCases = [
  ["draft", silent, null],
  ["compare", silent, ready],
  ["compare", ready, silent],
  ["compare", silent, silent],
  ["compare", null, silent],
  ["compare", silent, null],
];

function verifyIntegrityText(text) {
  assert.match(text, /silent/i);
  assert.match(text, /source file/i);
  assert.match(text, /approval/i);
}

test("standalone silent recording guidance requests source checks", () => {
  const order = report.buildV42SuggestedEditOrder(silent);
  const difficulty = report.estimateV42RevisionDifficulty(silent);

  assert.match(order[0], /silent/i);
  assert.match(order[0], /source file/i);
  assert.equal(difficulty.label, "Recording integrity issue");

  assert.doesNotMatch(
    order.join(" "),
    /Upload and analyze the required recording/
  );
});

test("all client tones withhold musical assessment for silence", () => {
  for (const [mode, original, revised] of blockedCases) {
    const active = mode === "compare"
      ? revised || original
      : original;

    const drafts = report.buildV42ClientToneDrafts(
      session,
      mode,
      active,
      { draft: original, revised }
    );

    assert.equal(drafts.length, 3);

    for (const item of drafts) {
      verifyIntegrityText(item.draft);
      assert.match(item.draft, /withheld/i);
      assert.doesNotMatch(item.draft, /\d+\/100/);
    }
  }

  const standalone = report.buildV42ClientToneDrafts(
    session, "compare", silent
  );

  verifyIntegrityText(standalone[0].draft);
});

test("legacy before-after explanations withhold silent comparisons", () => {
  for (const [mode, original, revised] of blockedCases) {
    if (mode !== "compare") continue;

    const result = report.buildV42BeforeAfterExplanation(
      original, revised
    );

    assert.equal(result.improvementLabel, "Comparison withheld");
    assert.equal(result.priorityChange, "Not assessed");

    verifyIntegrityText(result.clientSafeLine);
  }
});

test("smart composer replaces musical plans with recording integrity guidance", () => {
  for (const args of blockedCases) {
    const result = report.buildV42SmartReportComposer(
      session, ...args
    );

    verifyIntegrityText(result.clientReadySummary);

    assert.match(result.executiveSummary, /withheld/i);
    assert.match(result.confidenceLine, /not assessed/i);
    assert.equal(result.reportSections[0].title, "Recording Integrity");

    assert.doesNotMatch(
      result.producerPlan.join(" "),
      /arrangement variation|Investigate the texture indicator/
    );
  }
});

test("quality gate preserves incomplete analysis and producer approval", () => {
  for (const args of blockedCases) {
    const gate = report.buildV42ReportQualityGate(
      session, ...args
    );

    assert.equal(gate.label, "Recording integrity issue");
    assert.equal(gate.recordingIntegrityBlocked, true);
    assert.equal(gate.analysisComplete, false);
    assert.equal(gate.producerApprovalRequired, true);

    verifyIntegrityText(gate.recommendation);
  }
});

test("output pack withholds ordinary musical revision suggestions", () => {
  for (const args of blockedCases) {
    const pack = report.buildV42ReportOutputPack(
      session, ...args
    );

    verifyIntegrityText(pack.clientUpdate);
    verifyIntegrityText(pack.producerBrief);
    verifyIntegrityText(pack.revisionChecklist);

    assert.doesNotMatch(
      pack.revisionChecklist,
      /Investigate the texture indicator|arrangement variation|Upload and analyze the required recording/
    );
  }
});

test("handoff manifest and control center retain blocked delivery status", () => {
  for (const args of blockedCases) {
    const handoff = report.buildV42FinalReportHandoff(
      session, ...args
    );

    const manifest = report.buildV42ReportExportManifest(
      session, ...args
    );

    const center = report.buildV42ReportControlCenter(
      session, ...args
    );

    assert.equal(handoff.handoffStatus, "Recording integrity issue");
    assert.equal(handoff.analysisComplete, false);
    assert.equal(manifest.readyCount, 0);
    assert.ok(manifest.manifestItems.every((item) => !item.ready));

    assert.equal(center.statusLabel, "Recording integrity issue");
    assert.equal(center.analysisComplete, false);
    assert.equal(center.producerApprovalRequired, true);

    verifyIntegrityText(handoff.finalRecommendation);
    verifyIntegrityText(manifest.exportRecommendation);
    verifyIntegrityText(center.nextMove);

    assert.match(center.warnings[0], /silent/i);
  }
});

test("ordinary and incomplete non-silent reports retain existing policies", () => {
  const complete = report.buildV42ReportQualityGate(
    session, "compare", ready, ready
  );

  assert.equal(complete.analysisComplete, true);
  assert.equal(complete.recordingIntegrityBlocked, false);

  const partial = report.buildV42ReportQualityGate(
    session, "compare", ready, null
  );

  assert.equal(partial.analysisComplete, false);
  assert.equal(partial.label, "Analysis incomplete");

  const missing = report.buildV42ReportQualityGate(
    session, "draft", null
  );

  assert.equal(missing.label, "Awaiting analysis");

  const draft = report.buildV42ReportQualityGate(
    session, "draft", ready, silent
  );

  assert.equal(draft.analysisComplete, true);
  assert.equal(draft.recordingIntegrityBlocked, false);
});
