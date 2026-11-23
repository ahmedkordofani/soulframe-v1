import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const app = readFileSync(
  new URL("../src/App.jsx", import.meta.url),
  "utf8"
);

const panel = readFileSync(
  new URL(
    "../src/listening/ProducerBeforeAfterVerificationPanel.jsx",
    import.meta.url
  ),
  "utf8"
);

function sectionBetween(source, start, end) {
  const first = source.indexOf(start);
  assert.ok(first >= 0, `Missing section: ${start}`);

  const last = source.indexOf(end, first + start.length);
  assert.ok(last > first, `Missing section boundary: ${end}`);

  return source.slice(first, last);
}

const originalHandler = sectionBetween(
  app,
  "function handleDraftFileChange(event) {",
  "function handleHumanizedFileChange(event) {"
);

const revisedHandler = sectionBetween(
  app,
  "function handleHumanizedFileChange(event) {",
  "const productView = ("
);

const clearsComparisons =
  /setProducerBeforeAfterVerifications\s*\(\s*\[\s*\]\s*\)/;

test("original recording upload preserves assessments", () => {
  assert.doesNotMatch(originalHandler, clearsComparisons);
  assert.match(originalHandler, /setDraftAudioMetadata\(/);
  assert.match(originalHandler, /setDraftAudioUrl\(/);
});

test("revised recording upload preserves assessments", () => {
  assert.doesNotMatch(revisedHandler, clearsComparisons);
  assert.match(revisedHandler, /setHumanizedAudioMetadata\(/);
  assert.match(revisedHandler, /setHumanizedAudioUrl\(/);
});

test("project restoration retains comparison restoration", () => {
  const restore = sectionBetween(
    app,
    "function loadSavedProjectSnapshot(projectId) {",
    "function applyStoredProject(record) {"
  );

  assert.match(
    restore,
    /sanitizeProducerBeforeAfterVerifications\(/
  );

  assert.match(
    restore,
    /setProducerBeforeAfterVerifications\(restoredComparisons\)/
  );
});

test("resetting a project still clears comparisons", () => {
  const reset = sectionBetween(
    app,
    "function resetProjectSession() {",
    "function applyDemoPreset(presetKey) {"
  );

  assert.match(reset, clearsComparisons);
});

test("applying a new demo preset still clears comparisons", () => {
  const preset = sectionBetween(
    app,
    "function applyDemoPreset(presetKey) {",
    "function loadSavedProjectSnapshot(projectId) {"
  );

  assert.match(preset, clearsComparisons);
});

test("recording a new assessment requires a metadata match", () => {
  const guard = sectionBetween(
    panel,
    "const canSave = Boolean(",
    "function saveVerification() {"
  );

  assert.match(guard, /recordingsReady\s*&&/);
  assert.match(guard, /savedRecordingMatch\s*&&/);
  assert.match(guard, /confirmed\s*&&/);
});

test("saved comparison displays reconnection warnings", () => {
  assert.match(panel, /Saved Audio Reconnection/);
  assert.match(panel, /RECONNECTION_MESSAGES/);
  assert.match(panel, /metadata-mismatch/);
  assert.match(panel, /getRecordingReconnectionStatus/);
});