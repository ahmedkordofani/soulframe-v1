import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const app = readFileSync(
  new URL("../src/App.jsx", import.meta.url),
  "utf8"
);

function section(start, end) {
  const first = app.indexOf(start);
  assert.ok(first >= 0, `Missing section: ${start}`);

  const last = app.indexOf(end, first + start.length);
  assert.ok(last > first, `Missing boundary: ${end}`);

  return app.slice(first, last);
}

const invalidator = section(
  "function invalidateFingerprintRequests() {",
  "function clearLoadedAudioForProjectSwitch() {"
);

const cleanup = section(
  "function clearLoadedAudioForProjectSwitch() {",
  "function resetProjectSession() {"
);

test("invalidates both fingerprint request generations", () => {
  assert.match(
    invalidator,
    /draftFingerprintRequestRef\.current\s*\+=\s*1/
  );
  assert.match(
    invalidator,
    /revisedFingerprintRequestRef\.current\s*\+=\s*1/
  );
});

test("clears old recording selections and URLs", () => {
  assert.match(cleanup, /setDraftFile\(""\)/);
  assert.match(cleanup, /setHumanizedFile\(""\)/);
  assert.match(cleanup, /setDraftAudioUrl\(""\)/);
  assert.match(cleanup, /setHumanizedAudioUrl\(""\)/);
  assert.match(cleanup, /invalidateFingerprintRequests\(\)/);
});

test("clears previous audio metadata and analyses", () => {
  assert.match(cleanup, /setDraftAudioMetadata\(null\)/);
  assert.match(cleanup, /setHumanizedAudioMetadata\(null\)/);
  assert.match(cleanup, /setDraftAudioAnalysis\(null\)/);
  assert.match(cleanup, /setHumanizedAudioAnalysis\(null\)/);
});

test("project reset cancels outdated fingerprints", () => {
  const reset = section(
    "function resetProjectSession() {",
    "function applyDemoPreset(presetKey) {"
  );
  assert.match(reset, /clearLoadedAudioForProjectSwitch\(\)/);
});

test("demo preset switch cancels outdated fingerprints", () => {
  const preset = section(
    "function applyDemoPreset(presetKey) {",
    "function loadSavedProjectSnapshot(projectId) {"
  );
  assert.match(preset, /clearLoadedAudioForProjectSwitch\(\)/);
});

test("local project restoration clears previous audio", () => {
  const restore = section(
    "function loadSavedProjectSnapshot(projectId) {",
    "function applyStoredProject(record) {"
  );
  assert.match(restore, /clearLoadedAudioForProjectSwitch\(\)/);
  assert.match(
    restore,
    /setProducerBeforeAfterVerifications\(restoredComparisons\)/
  );
});

test("hosted project switching invalidates fingerprints", () => {
  const hosted = section(
    "function applyStoredProject(record) {",
    "const selectedReport ="
  );
  assert.match(hosted, /invalidateFingerprintRequests\(\)/);
  assert.match(hosted, /setDraftAudioMetadata\(null\)/);
  assert.match(hosted, /setHumanizedAudioMetadata\(null\)/);
});