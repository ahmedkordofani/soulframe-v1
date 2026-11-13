import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const source = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");

const start = source.indexOf("function buildClientSafeReportSummaryText(");
const end = source.indexOf("function buildRevisionChecklistItems(", start);

assert.ok(start >= 0 && end > start);

const functionSource = source.slice(start, end);

const buildSummary = runInNewContext(
  `${functionSource}\nbuildClientSafeReportSummaryText`,
  {
    buildActionPlanForTone: () => [
      { action: "Review the mix", detail: "Confirm by listening" },
    ],
    getHumanizationPriorityScore: () => 0,
    getHumanizationPriorityLabel: () => "Waiting for Audio",
    getTechnicalReadinessScore: () => 80,
    getSessionValue: (session, key) => session[key] || "Not specified",
  }
);

const session = {
  projectName: "Test Track",
  clientName: "Test Client",
};

const report = {
  priorities: ["Check vocal phrasing", "Check arrangement"],
};

test("client-safe summary identifies demo suggestions", () => {
  const text = buildSummary(session, report, null, "draft");

  assert.match(text, /illustrative SoulFrame demo preset/);
  assert.match(text, /not verified listening findings/);
});

test("client-safe summary requires producer approval", () => {
  const text = buildSummary(session, report, null, "draft");

  assert.match(text, /listening review and approval are required/);
  assert.doesNotMatch(text, /I reviewed the track|I will use these points/);
});

test("missing audio remains explicitly pending", () => {
  const text = buildSummary(session, report, null, "draft");

  assert.match(text, /Waiting for uploaded audio/);
  assert.match(text, /After listening, confirm the action plan/);
});