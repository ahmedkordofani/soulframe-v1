import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const app = readFileSync(
  new URL("../src/App.jsx", import.meta.url),
  "utf8"
);

const panel = readFileSync(
  new URL("../src/listening/ProducerIntelligencePanel.jsx", import.meta.url),
  "utf8"
);

const reportView = app.match(
  /^function ReportView\([^\r\n]*\{[\s\S]*?^\}[ \t]*\r?$/m
)?.[0];

assert.ok(reportView, "ReportView not found");

test("Producer Intelligence is connected only to producer report tone", () => {
  assert.match(
    app,
    /import ProducerIntelligencePanel from "\.\/listening\/ProducerIntelligencePanel\.jsx";/
  );

  assert.match(
    reportView,
    /\{reportTone === "producer" \? \(\s*<ProducerIntelligencePanel[\s\S]*?\/>\s*\) : null\}/
  );

  assert.equal(
    (app.match(/<ProducerIntelligencePanel\b/g) || []).length,
    1
  );
});

test("Producer Intelligence receives all current evidence inputs", () => {
  const element = reportView.match(
    /<ProducerIntelligencePanel\b[\s\S]*?\/>/
  )?.[0];

  assert.ok(element);

  const bindings = {
    projectSession: "projectSession",
    reviewMode: "reviewMode",
    observations: "producerObservations",
    progress: "producerRevisionProgress",
    verifications: "producerBeforeAfterVerifications",
    originalMetadata: "draftAudioMetadata",
    revisedMetadata: "humanizedAudioMetadata",
    originalUrl: "originalAudioUrl",
    revisedUrl: "revisedAudioUrl",
    draftAudioAnalysis: "draftAudioAnalysis",
    humanizedAudioAnalysis: "humanizedAudioAnalysis",
  };

  for (const [name, value] of Object.entries(bindings)) {
    assert.ok(
      element.includes(`${name}={${value}}`),
      `Missing evidence binding: ${name}`
    );
  }

  assert.ok(
    reportView.indexOf("<ProducerIntelligencePanel") <
    reportView.indexOf("<ProducerListeningReviewPanel")
  );
});

test("panel derives live guidance and suppresses audio-free demo content", () => {
  assert.match(
    panel,
    /const guidance = buildProducerWorkflowGuidance\(props\);/
  );

  assert.match(
    panel,
    /if \(!guidance\.applicable \|\| !guidance\.summary\) return null;/
  );

  assert.match(
    panel,
    /guidance\.recommendations\.map/
  );
});

test("panel distinguishes recorded progress from current comparison evidence", () => {
  for (const property of [
    "summary.recordedOpenTaskCount",
    "summary.recordedProgress.verified",
    "summary.comparisons.current",
    "summary.comparisons.notCurrent",
    "summary.comparisons.missing",
    "summary.comparisons.currentOutcomes[key]",
  ]) {
    assert.ok(panel.includes(property), property);
  }

  assert.match(
    panel,
    /const comparisonMode = props\.reviewMode === "compare";/
  );

  assert.match(
    panel,
    /if \(comparisonMode\)/
  );

  assert.match(
    panel,
    /\{comparisonMode \? \(/
  );
});

test("producer panel remains read-only and preserves approval boundaries", () => {
  assert.match(
    panel,
    /Producer listening and approval are still required/
  );

  assert.match(
    panel,
    /Private workspace/
  );

  assert.doesNotMatch(
    panel,
    /onClick=|onChange=|localStorage|sessionStorage|navigator\.clipboard|<button\b|<input\b/
  );

  assert.doesNotMatch(
    panel,
    /props\.(observations|progress|verifications|originalMetadata|revisedMetadata)\./
  );
});
