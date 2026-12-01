import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  buildV42ReportQualityGate,
} from "../src/report/reportBuilders.js";

const source = readFileSync(
  new URL("../src/App.jsx", import.meta.url),
  "utf8"
);

function extractComponent(name) {
  const pattern = new RegExp(
    `^function ${name}\\([^\\r\\n]*\\{[\\s\\S]*?^\\}[ \\t]*\\r?$`,
    "m"
  );

  const match = source.match(pattern);

  assert.ok(match, `Missing component: ${name}`);

  return match[0];
}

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

test("dashboard status uses the shared evidence quality gate", () => {
  const dashboard = extractComponent(
    "buildV50CleanDashboardPrioritySummary"
  );

  assert.match(
    dashboard,
    /const mainStatus = qualityGate\.label;/
  );

  assert.doesNotMatch(
    dashboard,
    /Client-ready after final read-through|mainStatus = "Producer-ready"/
  );
});

test("dashboard quality gate cannot approve incomplete comparisons", () => {
  const missing = buildV42ReportQualityGate(
    undefined, "compare", null, null
  );

  assert.equal(missing.label, "Awaiting analysis");

  for (const [draft, revised] of [
    [ready, null],
    [null, ready],
  ]) {
    const result = buildV42ReportQualityGate(
      undefined, "compare", draft, revised
    );

    assert.equal(result.label, "Analysis incomplete");
    assert.equal(result.analysisComplete, false);
    assert.equal(result.producerApprovalRequired, true);
  }
});

test("live comparison retains individual rows without aggregate improvement scoring", () => {
  const component = extractComponent(
    "BeforeAfterComparisonSummary"
  );

  assert.match(
    component,
    /buildBeforeAfterComparison\(/
  );

  assert.match(component, /comparisonRows\.map/);

  assert.match(
    component,
    /Technical Comparison Indicators/
  );

  assert.doesNotMatch(
    component,
    /getBeforeAfterImprovementScore|getBeforeAfterImprovementLabel|Technical Improvement Score/
  );
});

test("comparison guidance requires independent producer approval", () => {
  const component = extractComponent(
    "BeforeAfterComparisonSummary"
  );

  assert.match(
    component,
    /No aggregate musical improvement score is assigned/
  );

  assert.match(
    component,
    /Technical changes do not establish musical improvement/
  );

  assert.match(
    component,
    /Producer listening and approval are required before client delivery/
  );
});
