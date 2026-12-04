import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  isReportAnalysisComplete,
} from "../src/report/reportReadiness.js";

const source = readFileSync(
  new URL("../src/App.jsx", import.meta.url),
  "utf8"
);

const builder = source.match(
  /^function buildV51OutputWorkspaceSummary\([^\r\n]*\{[\s\S]*?^\}[ \t]*\r?$/m
)?.[0];

assert.ok(builder, "Output summary builder not found");

const ready = { status: "Ready" };
const waiting = { status: "Waiting" };

function buildSummary(
  mode,
  draft,
  revised,
  briefLength = 180,
  updateLength = 160
) {
  const build = new Function(
    "defaultProjectSession",
    "buildV42ReportOutputPack",
    "buildV42FinalReportHandoff",
    "buildV42ReportExportManifest",
    "buildV42ReportControlCenter",
    "isReportAnalysisComplete",
    `return (${builder});`
  )(
    {},
    () => ({
      producerBrief: "x".repeat(briefLength),
      clientUpdate: "x".repeat(updateLength),
    }),
    () => ({
      handoffScore: 100,
      handoffStatus: "Test handoff",
      finalRecommendation: "Producer approval required",
    }),
    () => ({
      readyCount: 0,
      totalItems: 4,
      exportRecommendation: "Review export drafts",
    }),
    () => ({
      recommendedOutput: "Review",
      nextMove: "Review evidence",
    }),
    isReportAnalysisComplete
  );

  return build({}, mode, draft, revised);
}

function getCard(summary, label) {
  const card = summary.outputCards.find(
    (item) => item.label === label
  );

  assert.ok(card, label);
  return card;
}

function assertReviewRequired(summary) {
  for (const label of ["Producer Brief", "Client Update"]) {
    const card = getCard(summary, label);

    assert.equal(card.value, "Review");
    assert.match(card.detail, /analysis is incomplete/i);
  }
}

test("long preliminary text cannot establish Output readiness", () => {
  assertReviewRequired(
    buildSummary("draft", null, null)
  );

  assertReviewRequired(
    buildSummary("compare", waiting, waiting)
  );
});

test("one-sided comparisons cannot mark Output drafts ready", () => {
  for (const [draft, revised] of [
    [ready, null],
    [null, ready],
    [ready, waiting],
    [waiting, ready],
  ]) {
    assertReviewRequired(
      buildSummary("compare", draft, revised)
    );
  }
});

test("complete comparisons permit prepared drafts but retain approval boundaries", () => {
  const summary = buildSummary("compare", ready, ready);

  const brief = getCard(summary, "Producer Brief");
  const update = getCard(summary, "Client Update");

  assert.equal(brief.value, "Ready");
  assert.equal(update.value, "Ready");

  assert.match(brief.detail, /not delivery approval/i);
  assert.match(update.detail, /producer review and approval/i);
});

test("draft mode does not require an unrelated revised recording", () => {
  for (const revised of [null, waiting, ready]) {
    const summary = buildSummary("draft", ready, revised);

    assert.equal(
      getCard(summary, "Producer Brief").value,
      "Ready"
    );

    assert.equal(
      getCard(summary, "Client Update").value,
      "Ready"
    );
  }

  assertReviewRequired(
    buildSummary("draft", null, ready)
  );
});

test("technical completion preserves existing text length thresholds", () => {
  const short = buildSummary(
    "compare", ready, ready, 120, 100
  );

  assert.equal(
    getCard(short, "Producer Brief").value,
    "Review"
  );

  assert.equal(
    getCard(short, "Client Update").value,
    "Review"
  );

  const long = buildSummary(
    "compare", ready, ready, 121, 101
  );

  assert.equal(
    getCard(long, "Producer Brief").value,
    "Ready"
  );

  assert.equal(
    getCard(long, "Client Update").value,
    "Ready"
  );
});
