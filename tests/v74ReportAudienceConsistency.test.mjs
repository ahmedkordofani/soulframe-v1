import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(
  new URL("../src/App.jsx", import.meta.url),
  "utf8"
).replace(/\r\n/g, "\n");

function getFunction(name) {
  const pattern = new RegExp(
    "^function " + name +
    "\\([^\\r\\n]*\\{[\\s\\S]*?^\\}[ \\t]*$",
    "m"
  );

  const match = source.match(pattern);
  assert.ok(match, `${name} not found`);
  return match[0];
}

const report = getFunction("ReportView");
const actions = getFunction("HumanizationActionPlanPanel");
const checklist = getFunction("RevisionChecklistPanel");

test("private listening panels require producer report tone", () => {
  assert.match(
    report,
    /\{reportTone === "producer" \? <ProducerListeningReviewPanel\b/
  );

  assert.match(
    report,
    /\{reportTone === "producer" && reviewMode === "compare" \? \(\s*<div id="guided-before-after-verification" tabIndex=\{-1\} className="[^"]*">\s*<ProducerBeforeAfterVerificationPanel\b[^<>]*?\/>\s*<\/div>\s*\) : null\}/
  );

  assert.match(
    report,
    /\{reportTone === "producer" \? \(\s*<ProducerIntelligencePanel\b/
  );
});

test("both revision views receive the parent report audience", () => {
  for (const name of [
    "HumanizationActionPlanPanel",
    "RevisionChecklistPanel",
  ]) {
    const call = report.match(
      new RegExp("<" + name + "\\b[^\\r\\n]*?/>")
    )?.[0];

    assert.ok(call, name);
    assert.ok(call.includes("reportTone={reportTone}"));

    assert.ok(
      call.includes("producerNextAction={producerNextAction}")
    );
  }

  assert.match(actions, /reportTone = "client"/);
  assert.match(checklist, /reportTone = "client"/);
});

test("client report overrides the stored action plan tone preference", () => {
  const declaration = actions.match(
    /const noteTone = reportTone === "producer"\s*\?\s*preferredNoteTone\s*:\s*"client";/
  )?.[0];

  assert.ok(declaration);

  const getEffectiveTone = new Function(
    "reportTone",
    "preferredNoteTone",
    `${declaration}\nreturn noteTone;`
  );

  assert.equal(
    getEffectiveTone("client", "producer"),
    "client"
  );

  assert.equal(
    getEffectiveTone("producer", "producer"),
    "producer"
  );

  assert.equal(
    getEffectiveTone("producer", "client"),
    "client"
  );

  assert.equal(
    getEffectiveTone(undefined, "producer"),
    "client"
  );

  assert.match(
    actions,
    /buildActionPlanForTone\(activeAnalysis, noteTone, evidenceContext\)/
  );

  assert.match(
    actions,
    /reportTone === "producer" \? \["producer", "client"\] : \["client"\]/
  );
});

test("private revision tasks respect the effective report audience", () => {
  assert.match(
    actions,
    /\{noteTone === "producer" \? <ProducerRevisionTasksSection\b/
  );

  assert.match(
    checklist,
    /\{reportTone === "producer" \? <ProducerRevisionTasksSection\b/
  );

  assert.match(
    actions,
    /nextAction=\{producerNextAction\} mode="actions"/
  );

  assert.match(
    checklist,
    /nextAction=\{producerNextAction\} mode="checklist"/
  );
});

test("shared technical evidence and existing export builders remain available", () => {
  assert.match(report, /<AudioFactsSummary\b/);
  assert.match(report, /<BeforeAfterComparisonSummary\b/);
  assert.match(report, /<SessionSummaryCard\b/);

  assert.match(
    actions,
    /navigator\.clipboard\.writeText\(buildClientActionPlanText\(/
  );

  assert.match(
    checklist,
    /navigator\.clipboard\.writeText\(buildRevisionChecklistText\(/
  );

  assert.match(
    actions,
    /downloadTextFile\(fileName, buildClientActionPlanText\(/
  );

  assert.match(
    checklist,
    /downloadTextFile\(fileName, buildRevisionChecklistText\(/
  );
});
