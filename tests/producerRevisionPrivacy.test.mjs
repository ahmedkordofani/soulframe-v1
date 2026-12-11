import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const app = readFileSync(
  new URL("../src/App.jsx", import.meta.url),
  "utf8"
).replace(/\r\n?/g, "\n");

function sectionBetween(start, end) {
  const startIndex = app.indexOf(start);

  assert.notEqual(
    startIndex,
    -1,
    `Missing source anchor: ${start}`
  );

  const endIndex = app.indexOf(
    end,
    startIndex + start.length
  );

  assert.notEqual(
    endIndex,
    -1,
    `Missing source boundary: ${end}`
  );

  return app.slice(startIndex, endIndex);
}

const clientGenerator = sectionBetween(
  "function buildClientActionPlanText(",
  "\nfunction buildClientSafeReportSummaryText("
);

const checklistGenerator = sectionBetween(
  "function buildRevisionChecklistText(",
  "\nfunction getActionPlanToneLabel("
);

const actionPanel = sectionBetween(
  "function HumanizationActionPlanPanel(",
  "\nfunction "
);

const checklistPanel = sectionBetween(
  "function RevisionChecklistPanel(",
  "\nfunction "
);

test("confirmed production actions are visible only in producer mode", () => {
  assert.match(
    actionPanel,
    /\{noteTone\s*===\s*"producer"\s*\?\s*<ProducerRevisionTasksSection\b[^>]*mode="actions"\s*\/>\s*:\s*null\s*\}/
  );
});

test("producer and client note modes remain selectable", () => {
  assert.match(
    actionPanel,
    /useState\("producer"\)/
  );

  assert.match(
    actionPanel,
    /onClick=\{\(\) => setNoteTone\(tone\)\}/
  );
});

test("client action plan generator uses client-safe guidance", () => {
  assert.match(
    clientGenerator,
    /buildActionPlanForTone\(analysis,\s*"client",\s*evidenceContext\)/
  );

  assert.doesNotMatch(
    clientGenerator,
    /\bproducerObservations\b|\bbuildProducerRevisionTasks\b|\bProducerRevisionTasksSection\b/
  );
});

test("client tone retains its sanitization boundary", () => {
  const toneBuilder = sectionBetween(
    "function buildActionPlanForTone(",
    "\nfunction buildClientActionPlanText("
  );

  assert.match(
    toneBuilder,
    /tone\s*!==\s*"client"/
  );

  assert.match(
    toneBuilder,
    /actionPlan\.map\(makeClientSafeAction\)/
  );
});

test("copy and download client plan use the same safe generator", () => {
  const calls = actionPanel.match(
    /buildClientActionPlanText\([^)]*\)/g
  ) || [];

  assert.equal(calls.length, 2);

  assert.match(
    actionPanel,
    /onClick=\{handleCopyClientActionPlan\}/
  );

  assert.match(
    actionPanel,
    /onClick=\{handleDownloadClientActionPlan\}/
  );

  for (const call of calls) {
    assert.doesNotMatch(
      call,
      /\bproducerObservations\b/
    );
  }
});

test("revision checklist export excludes private observation data", () => {
  assert.match(
    checklistGenerator,
    /buildRevisionChecklistItems\(report,\s*analysis,\s*reviewMode,\s*context\)/
  );

  assert.doesNotMatch(
    checklistGenerator,
    /\bproducerObservations\b|\bbuildProducerRevisionTasks\b|\bProducerRevisionTasksSection\b/
  );
});

test("revision checklist keeps private tasks separate from exports", () => {
  assert.match(
    checklistPanel,
    /<ProducerRevisionTasksSection\b[^>]*mode="checklist"\s*\/>/
  );

  const calls = checklistPanel.match(
    /buildRevisionChecklistText\([^;]*?\)/g
  ) || [];

  assert.equal(calls.length, 2);

  for (const call of calls) {
    assert.doesNotMatch(
      call,
      /\bproducerObservations\b/
    );
  }
});