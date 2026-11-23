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

  assert.ok(first >= 0, `Missing: ${start}`);
  assert.ok(last > first, `Missing boundary: ${end}`);

  return app.slice(first, last);
}

const helper = section(
  "function cancelPendingAudioAnalysis(ref) {",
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

test("both audio analysis controllers exist", () => {
  assert.match(
    app, /draftAudioAnalysisControllerRef = useRef\(null\)/
  );
  assert.match(
    app, /revisedAudioAnalysisControllerRef = useRef\(null\)/
  );
});

test("cancellation aborts and releases previous controller", () => {
  assert.match(helper, /const controller = ref\.current/);
  assert.match(helper, /ref\.current = null/);
  assert.match(helper, /controller\.abort\(\)/);
});

test("local project switches cancel both analyses", () => {
  assert.match(
    projectSwitch,
    /cancelPendingAudioAnalysis\(draftAudioAnalysisControllerRef\)/
  );
  assert.match(
    projectSwitch,
    /cancelPendingAudioAnalysis\(revisedAudioAnalysisControllerRef\)/
  );
});

test("hosted project switches cancel both analyses", () => {
  assert.match(
    hosted,
    /cancelPendingAudioAnalysis\(draftAudioAnalysisControllerRef\)/
  );
  assert.match(
    hosted,
    /cancelPendingAudioAnalysis\(revisedAudioAnalysisControllerRef\)/
  );
});

test("original upload aborts outdated analysis", () => {
  assert.match(
    original,
    /cancelPendingAudioAnalysis\(draftAudioAnalysisControllerRef\)/
  );
  assert.match(
    original,
    /draftAudioAnalysisControllerRef\.current = controller/
  );
  assert.match(
    original,
    /loadAudioHealthCheck\(\s*nextUrl,\s*guardedAnalysis,\s*controller\.signal/
  );
});

test("revised upload aborts outdated analysis", () => {
  assert.match(
    revised,
    /cancelPendingAudioAnalysis\(revisedAudioAnalysisControllerRef\)/
  );
  assert.match(
    revised,
    /revisedAudioAnalysisControllerRef\.current = controller/
  );
  assert.match(
    revised,
    /loadAudioHealthCheck\(\s*nextUrl,\s*guardedAnalysis,\s*controller\.signal/
  );
});

test("completed requests cannot clear newer controllers", () => {
  assert.match(
    original,
    /if \(draftAudioAnalysisControllerRef\.current === controller\)/
  );
  assert.match(
    revised,
    /if \(revisedAudioAnalysisControllerRef\.current === controller\)/
  );
  assert.match(original, /\.finally\(\(\) =>/);
  assert.match(revised, /\.finally\(\(\) =>/);
});