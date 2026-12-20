import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  buildProducerWorkflowGuidance,
} from "../src/listening/producerWorkflowGuidance.js";

const app = readFileSync(
  new URL("../src/App.jsx", import.meta.url),
  "utf8"
);

const section = readFileSync(
  new URL("../src/listening/ProducerRevisionTasksSection.jsx", import.meta.url),
  "utf8"
);

function getFunction(name) {
  const pattern = new RegExp(
    "^function " + name +
    "\\([^\\r\\n]*\\{[\\s\\S]*?^\\}[ \\t]*\\r?$",
    "m"
  );

  const match = app.match(pattern);
  assert.ok(match, `${name} not found`);
  return match[0];
}

test("revision next action is derived only for producer report tone", () => {
  const report = getFunction("ReportView");

  assert.match(
    report,
    /const producerGuidance = reportTone === "producer"\s*\?\s*buildProducerWorkflowGuidance\(\{[\s\S]*?\}\)\s*:\s*null;/
  );

  assert.match(
    report,
    /const producerNextAction = producerGuidance\?\.recommendations\[0\] \?\? null;/
  );

  for (const binding of [
    "observations: producerObservations",
    "progress: producerRevisionProgress",
    "verifications: producerBeforeAfterVerifications",
    "originalMetadata: draftAudioMetadata",
    "revisedMetadata: humanizedAudioMetadata",
    "originalUrl: originalAudioUrl",
    "revisedUrl: revisedAudioUrl",
  ]) {
    assert.ok(report.includes(binding), binding);
  }
});

test("both revision views receive the same derived recommendation", () => {
  const report = getFunction("ReportView");

  for (const [name, mode] of [
    ["HumanizationActionPlanPanel", "actions"],
    ["RevisionChecklistPanel", "checklist"],
  ]) {
    const call = report.match(
      new RegExp("<" + name + "\\b[^\\r\\n]*?/>")
    )?.[0];

    assert.ok(call);
    assert.ok(
      call.includes("producerNextAction={producerNextAction}")
    );

    const component = getFunction(name);

    assert.ok(
      component.includes("producerNextAction = null")
    );

    assert.ok(
      component.includes(
        `nextAction={producerNextAction} mode="${mode}"`
      )
    );
  }
});

test("revision guidance is optional and preserves existing task rendering", () => {
  assert.match(section, /nextAction = null/);
  assert.match(section, /\{nextAction \? \(/);
  assert.match(section, /\{nextAction\.title\}/);
  assert.match(section, /\{nextAction\.detail\}/);
  assert.match(section, /tasks\.map\(/);
  assert.match(section, /onProgressChange/);
});

test("first recommendation follows required technical analysis", () => {
  const ready = { status: "Ready" };

  for (const [draft, revised, expected] of [
    [null, null, "analyze-original"],
    [ready, null, "analyze-revised"],
    [null, ready, "analyze-original"],
  ]) {
    const guidance = buildProducerWorkflowGuidance({
      reviewMode: "compare",
      draftAudioAnalysis: draft,
      humanizedAudioAnalysis: revised,
    });

    assert.equal(
      guidance.recommendations[0].id,
      expected
    );

    assert.equal(
      guidance.producerApprovalRequired,
      true
    );
  }
});

test("audio-free demo guidance cannot populate revision recommendations", () => {
  const guidance = buildProducerWorkflowGuidance({
    projectSession: { projectOrigin: "demo" },
  });

  assert.equal(guidance.applicable, false);
  assert.equal(guidance.recommendations[0] ?? null, null);
});

test("new revision recommendation is not connected to report exports", () => {
  const occurrences = app.split("\n").filter(
    (line) => line.includes("producerNextAction")
  );

  // One additional private binding connects the same recommendation to listening review.
  assert.equal(occurrences.length, 8);
  const report = getFunction("ReportView");
  assert.match(
    report,
    /\{reportTone === "producer" \? <ProducerListeningReviewPanel\b[^\r\n]*?\bnextAction=\{producerNextAction\}[^\r\n]*?\/> : null\}/
  );

  for (const line of occurrences) {
    assert.doesNotMatch(
      line,
      /export|clipboard|download|buildFullReportText|localStorage|supabase/i
    );
  }
});

test("shared guidance has one derivation and stays inside producer presentation", () => {
  const report = getFunction("ReportView");
  assert.equal((report.match(/\bbuildProducerWorkflowGuidance\(/g) || []).length, 1);
  const references = app.split("\n").filter(
    (line) => /\bproducerGuidance\b/.test(line)
  );
  assert.equal(references.length, 3);
  for (const line of references) {
    assert.doesNotMatch(
      line,
      /export|clipboard|download|buildFullReportText|localStorage|supabase/i
    );
  }
});

test("shared guidance receives project provenance and both analysis inputs", () => {
  const report = getFunction("ReportView");
  const derivation = report.match(
    /const producerGuidance = reportTone === "producer"\s*\?\s*buildProducerWorkflowGuidance\(\{([\s\S]*?)\}\)/
  )?.[1];
  assert.ok(derivation);
  for (const binding of [
    "projectSession",
    "reviewMode",
    "draftAudioAnalysis",
    "humanizedAudioAnalysis",
  ]) {
    assert.ok(derivation.split("\n").some(
      (line) => line.trim() === `${binding},`
    ), binding);
  }
});
