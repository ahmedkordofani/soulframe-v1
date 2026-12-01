import test from "node:test";
import assert from "node:assert/strict";

import {
  buildV42FinalReportHandoff,
  buildV42FinalReportHandoffText,
  buildV42ReportExportManifest,
  buildV42ReportExportManifestText,
  buildV42ReportControlCenter,
  buildV42ReportControlCenterText,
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

const cases = [
  [null, null],
  [ready, null],
  [null, ready],
  [ready, { status: "Waiting" }],
  [{ status: "Error" }, ready],
];

test("incomplete comparison evidence cannot complete a handoff", () => {
  for (const [draft, revised] of cases) {
    const result = buildV42FinalReportHandoff(
      undefined, "compare", draft, revised
    );

    assert.equal(result.analysisComplete, false);
    assert.equal(result.producerApprovalRequired, true);
    assert.equal(result.scoreType, "handoff-preparation");

    assert.ok([
      "Awaiting analysis",
      "Analysis incomplete",
    ].includes(result.handoffStatus));

    assert.ok(result.handoffSteps.every(
      (step) => !step.done
    ));
  }
});

test("complete technical analysis does not establish producer approval", () => {
  const result = buildV42FinalReportHandoff(
    undefined, "compare", ready, ready
  );

  assert.equal(result.analysisComplete, true);
  assert.equal(result.producerApprovalRequired, true);

  const approval = result.handoffSteps.find(
    (step) => step.label ===
      "Producer listening review and approval"
  );

  assert.ok(approval);
  assert.equal(approval.done, false);

  assert.ok(result.handoffScore <= 80);
  assert.match(
    result.finalRecommendation,
    /Producer listening and approval are required/
  );
});

test("incomplete analysis cannot mark export drafts as prepared", () => {
  for (const [draft, revised] of cases) {
    const manifest = buildV42ReportExportManifest(
      undefined, "compare", draft, revised
    );

    assert.equal(manifest.analysisComplete, false);
    assert.equal(manifest.readyCount, 0);
    assert.equal(manifest.totalItems, 4);
    assert.equal(manifest.producerApprovalRequired, true);

    assert.ok(manifest.manifestItems.every(
      (item) => !item.ready
    ));

    assert.match(
      manifest.exportRecommendation,
      /working drafts, not completed assessments/
    );
  }
});

test("prepared export drafts remain subject to producer approval", () => {
  const manifest = buildV42ReportExportManifest(
    undefined, "compare", ready, ready
  );

  assert.equal(manifest.analysisComplete, true);
  assert.equal(manifest.readinessType, "draft-preparation");
  assert.equal(manifest.producerApprovalRequired, true);

  assert.equal(
    manifest.readyCount,
    manifest.manifestItems.filter(
      (item) => item.ready
    ).length
  );

  assert.match(
    manifest.exportRecommendation,
    /Producer listening and approval are required/
  );
});

test("control center prioritizes missing analysis over client wording", () => {
  for (const [draft, revised] of cases) {
    const center = buildV42ReportControlCenter(
      undefined, "compare", draft, revised
    );

    assert.equal(center.analysisComplete, false);
    assert.equal(center.producerApprovalRequired, true);
    assert.equal(center.recommendedOutput, "Revision Checklist");

    assert.ok([
      "Awaiting analysis",
      "Analysis incomplete",
    ].includes(center.statusLabel));

    assert.match(center.nextMove, /technical analys/i);
  }
});

test("draft mode requires original analysis but not a revised recording", () => {
  const complete = buildV42FinalReportHandoff(
    undefined, "draft", ready, null
  );

  const revisedOnly = buildV42FinalReportHandoff(
    undefined, "draft", null, ready
  );

  assert.equal(complete.analysisComplete, true);
  assert.equal(revisedOnly.analysisComplete, false);
  assert.equal(revisedOnly.handoffStatus, "Awaiting analysis");
});

test("legacy text exports qualify preparation and delivery approval", () => {
  const args = [undefined, "compare", ready, ready];

  const handoff = buildV42FinalReportHandoffText(...args);
  const manifest = buildV42ReportExportManifestText(...args);
  const center = buildV42ReportControlCenterText(...args);

  assert.match(handoff, /preparation checks only/);
  assert.match(manifest, /Prepared output drafts:/);

  for (const output of [handoff, manifest, center]) {
    assert.match(
      output,
      /Producer listening and approval are required/
    );

    assert.doesNotMatch(
      output,
      /Status: Client-ready|Status: Almost ready/
    );
  }
});
