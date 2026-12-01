import test from "node:test";
import assert from "node:assert/strict";

import {
  estimateV42RevisionDifficulty,
  buildV42SuggestedEditOrder,
  buildV42ClientToneDrafts,
  buildV42SmartReportComposer,
  buildV42SmartReportComposerText,
  buildV42ReportOutputPack,
} from "../src/report/reportBuilders.js";

const flagged = {
  status: "Ready",
  brightness: "Bright / Potentially Harsh",
  textureStability: "Unstable / Busy",
  dynamics: "Compressed",
  clippingRisk: "High",
  sampleRate: 48000,
  channels: 2,
};

const stable = {
  status: "Ready",
  brightness: "Balanced",
  textureStability: "Stable",
  dynamics: "Moderate",
  clippingRisk: "Low",
  sampleRate: 48000,
  channels: 2,
};

test("revision difficulty is not inferred from technical priority", () => {
  assert.equal(
    estimateV42RevisionDifficulty(flagged).label,
    "High technical review priority"
  );

  assert.equal(
    estimateV42RevisionDifficulty(stable).label,
    "Lower technical review priority"
  );

  for (const input of [null, flagged, stable]) {
    const result = estimateV42RevisionDifficulty(input);

    assert.match(
      result.note,
      /Actual revision difficulty, effort and delivery readiness require producer assessment/
    );
  }
});

test("revision guidance investigates indicators rather than asserting artifacts", () => {
  const moves = buildV42SuggestedEditOrder(flagged).join(" ");

  assert.match(moves, /Investigate headroom/);
  assert.match(moves, /Listen for possible excessive brightness/);
  assert.match(moves, /Investigate the texture indicator by listening/);
  assert.match(moves, /only if an audible issue is confirmed/);
  assert.match(moves, /Review the dynamics indicator through listening/);

  assert.doesNotMatch(
    moves,
    /Smooth generated texture|Restore movement and contrast/
  );
});

test("all client tones preserve producer approval requirements", () => {
  for (const analysis of [null, flagged, stable]) {
    const drafts = buildV42ClientToneDrafts(
      undefined, "draft", analysis
    );

    assert.deepEqual(
      drafts.map((item) => item.tone),
      ["Professional", "Encouraging", "Direct"]
    );

    for (const item of drafts) {
      assert.match(
        item.draft,
        /Producer listening and approval are required/
      );

      assert.doesNotMatch(
        item.draft,
        /I reviewed the track|The track has a clear direction|Low difficulty|High difficulty/
      );
    }
  }
});

test("pending client tone drafts contain no invented scores", () => {
  const drafts = buildV42ClientToneDrafts(
    undefined, "draft", null
  );

  for (const item of drafts) {
    assert.match(item.draft, /Technical analysis is pending/);
    assert.doesNotMatch(item.draft, /\d+\/100/);
  }
});

test("one recording cannot establish comparison completion", () => {
  const drafts = buildV42ClientToneDrafts(
    undefined, "compare", stable
  );

  for (const item of drafts) {
    assert.match(
      item.draft,
      /comparison completion is not established/
    );

    assert.doesNotMatch(
      item.draft,
      /Both recordings have completed/
    );
  }
});

test("composer and output pack propagate completed comparison evidence", () => {
  const args = [undefined, "compare", flagged, stable];

  const report = buildV42SmartReportComposer(...args);
  const pack = buildV42ReportOutputPack(...args);

  assert.match(
    report.clientReadySummary,
    /Both recordings have completed technical analysis/
  );

  assert.match(report.confidenceLine, /\(heuristic\)/);

  assert.equal(pack.clientUpdate, report.clientReadySummary);

  assert.match(
    pack.clientUpdate,
    /Producer listening and approval are required/
  );

  assert.ok(
    report.exportReadiness.includes(
      "Required technical analysis complete"
    )
  );
});

test("incomplete comparison remains pending in composed outputs", () => {
  for (const [draft, revised] of [
    [flagged, null],
    [null, stable],
    [null, null],
  ]) {
    const report = buildV42SmartReportComposer(
      undefined, "compare", draft, revised
    );

    assert.ok(report.exportReadiness.includes(
      "Waiting for required technical analysis"
    ));

    assert.doesNotMatch(
      report.clientReadySummary,
      /Both recordings have completed/
    );
  }
});

test("draft composition does not require before-after analysis", () => {
  const report = buildV42SmartReportComposer(
    undefined, "draft", stable, null
  );

  assert.match(
    report.beforeAfterLine,
    /not required for draft review/
  );

  assert.ok(report.exportReadiness.includes(
    "Required technical analysis complete"
  ));
});

test("legacy composer exports identify client wording as draft material", () => {
  const output = buildV42SmartReportComposerText(
    undefined, "compare", flagged, stable
  );

  assert.match(output, /CLIENT SUMMARY DRAFT/);
  assert.doesNotMatch(output, /CLIENT-READY SUMMARY/);
  assert.match(output, /Producer listening and approval are required/);
});
