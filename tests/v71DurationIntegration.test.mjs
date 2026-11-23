import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const app = readFileSync(
  new URL("../src/App.jsx", import.meta.url),
  "utf8"
);

function section(start, end) {
  const first = app.indexOf(start);
  const last = app.indexOf(end, first + start.length);

  assert.ok(first >= 0, `Missing section: ${start}`);
  assert.ok(last > first, `Missing boundary: ${end}`);

  return app.slice(first, last);
}

const cancellation = section(
  "function cancelPendingDurationLoad(ref) {",
  "function invalidateFingerprintRequests() {"
);

const projectSwitch = section(
  "function clearLoadedAudioForProjectSwitch() {",
  "function resetProjectSession() {"
);

const hosted = section(
  "function applyStoredProject(record) {",
  "const selectedReport ="
);

const original = section(
  "function handleDraftFileChange(event) {",
  "function handleHumanizedFileChange(event) {"
);

const revised = section(
  "function handleHumanizedFileChange(event) {",
  "const productView = ("
);

test("both cleanup references are initialized", () => {
  assert.match(app, /draftDurationCleanupRef = useRef\(null\)/);
  assert.match(app, /revisedDurationCleanupRef = useRef\(null\)/);
});

test("cancellation releases the previous loader", () => {
  assert.match(cancellation, /const cleanup = ref\.current/);
  assert.match(cancellation, /ref\.current = null/);
  assert.match(cancellation, /cleanup\(\)/);
});

test("local project switches cancel both loaders", () => {
  assert.match(
    projectSwitch,
    /cancelPendingDurationLoad\(draftDurationCleanupRef\)/
  );
  assert.match(
    projectSwitch,
    /cancelPendingDurationLoad\(revisedDurationCleanupRef\)/
  );
  assert.match(
    projectSwitch,
    /invalidateFingerprintRequests\(\)/
  );
});

test("hosted project switches cancel both loaders", () => {
  assert.match(
    hosted,
    /cancelPendingDurationLoad\(draftDurationCleanupRef\)/
  );
  assert.match(
    hosted,
    /cancelPendingDurationLoad\(revisedDurationCleanupRef\)/
  );
});

test("original upload manages its own duration loader", () => {
  assert.match(
    original,
    /cancelPendingDurationLoad\(draftDurationCleanupRef\)/
  );
  assert.match(
    original,
    /draftDurationCleanupRef\.current = loadAudioDuration\(/
  );
  assert.match(original, /guardedMetadata\(update\)/);
  assert.match(original, /draftDurationCleanupRef\.current = null/);
});

test("revised upload manages its own duration loader", () => {
  assert.match(
    revised,
    /cancelPendingDurationLoad\(revisedDurationCleanupRef\)/
  );
  assert.match(
    revised,
    /revisedDurationCleanupRef\.current = loadAudioDuration\(/
  );
  assert.match(revised, /guardedMetadata\(update\)/);
  assert.match(revised, /revisedDurationCleanupRef\.current = null/);
});

test("fingerprint and analysis handlers remain connected", () => {
  assert.match(original, /applyAudioFingerprint\(/);
  assert.match(revised, /applyAudioFingerprint\(/);

  assert.match(
    original,
    /loadAudioHealthCheck\(\s*nextUrl,\s*guardedAnalysis,\s*controller\.signal\s*\)/
  );

  assert.match(
    revised,
    /loadAudioHealthCheck\(\s*nextUrl,\s*guardedAnalysis,\s*controller\.signal\s*\)/
  );
});