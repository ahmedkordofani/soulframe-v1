import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  createGuardedStateSetter,
} from "../src/listening/guardedAudioState.js";

function makeState(initial) {
  let value = initial;
  const pending = [];

  return {
    set(update) {
      pending.push(update);
    },
    flush() {
      for (const update of pending.splice(0)) {
        value = typeof update === "function"
          ? update(value)
          : update;
      }
      return value;
    },
    replace(next) {
      value = next;
    },
    get() {
      return value;
    },
  };
}

test("current audio analysis updates are accepted", () => {
  const state = makeState({ status: "Queued" });
  const guarded = createGuardedStateSetter(state.set, () => true);

  guarded({ status: "Ready", peak: 0.8 });

  assert.deepEqual(state.flush(), {
    status: "Ready",
    peak: 0.8,
  });
});

test("duration updates preserve existing fingerprints", () => {
  const state = makeState({
    name: "Recording.wav",
    sha256: "a".repeat(64),
  });

  const guarded = createGuardedStateSetter(state.set, () => true);

  guarded((current) => ({
    ...current,
    duration: 237,
  }));

  assert.equal(state.flush().duration, 237);
  assert.equal(state.get().sha256, "a".repeat(64));
});

test("stale audio analysis results are ignored", () => {
  const state = makeState({ status: "Queued" });

  const guarded = createGuardedStateSetter(
    state.set,
    () => false
  );

  guarded({ status: "Ready" });

  assert.deepEqual(state.flush(), {
    status: "Queued",
  });
});

test("stale duration updates are ignored", () => {
  const state = makeState({ duration: null });

  const guarded = createGuardedStateSetter(
    state.set,
    () => false
  );

  guarded((current) => ({
    ...current,
    duration: 120,
  }));

  assert.equal(state.flush().duration, null);
});

test("queued updates cannot cross project boundaries", () => {
  const state = makeState({ duration: null });
  let generation = 1;

  const guarded = createGuardedStateSetter(
    state.set,
    () => generation === 1
  );

  guarded((current) => ({
    ...current,
    duration: 100,
  }));

  generation = 2;

  state.replace({
    name: "New Project.wav",
    duration: null,
  });

  state.flush();

  assert.equal(state.get().duration, null);
  assert.equal(state.get().name, "New Project.wav");
});

test("newer uploads win over older queued results", () => {
  const state = makeState({ status: "Queued" });
  let generation = 1;

  const oldSetter = createGuardedStateSetter(
    state.set,
    () => generation === 1
  );

  oldSetter({ status: "Ready", peak: 0.1 });

  generation = 2;

  const newSetter = createGuardedStateSetter(
    state.set,
    () => generation === 2
  );

  newSetter({ status: "Ready", peak: 0.9 });

  assert.equal(state.flush().peak, 0.9);
});

test("outdated analysis errors cannot replace new results", () => {
  const state = makeState({ status: "Ready" });

  const oldSetter = createGuardedStateSetter(
    state.set,
    () => false
  );

  oldSetter({ status: "Unavailable" });

  assert.equal(state.flush().status, "Ready");
});

test("invalid guard dependencies are rejected", () => {
  assert.throws(
    () => createGuardedStateSetter(null, () => true),
    /must be functions/
  );

  assert.throws(
    () => createGuardedStateSetter(() => {}, null),
    /must be functions/
  );
});

const app = readFileSync(
  new URL("../src/App.jsx", import.meta.url),
  "utf8"
);

function handlerSection(start, end) {
  const first = app.indexOf(start);
  const last = app.indexOf(end, first + start.length);

  assert.ok(first >= 0 && last > first);
  return app.slice(first, last);
}

test("original recording guards duration and analysis", () => {
  const source = handlerSection(
    "function handleDraftFileChange(event) {",
    "function handleHumanizedFileChange(event) {"
  );

  assert.match(source, /createGuardedStateSetter/);
  assert.match(source, /const guardedDuration = \(update\) =>/);
  assert.match(source, /guardedMetadata\(update\)/);
  assert.match(source, /draftFingerprintRequestRef/);
  assert.match(
    source,
    /loadAudioDuration\(\s*nextUrl,\s*guardedDuration\s*\)/
  );
  assert.match(
    source,
    /loadAudioHealthCheck\(\s*nextUrl,\s*guardedAnalysis,\s*controller\.signal\s*\)/
  );
});

test("revised recording guards duration and analysis", () => {
  const source = handlerSection(
    "function handleHumanizedFileChange(event) {",
    "const productView = ("
  );

  assert.match(source, /createGuardedStateSetter/);
  assert.match(source, /const guardedDuration = \(update\) =>/);
  assert.match(source, /guardedMetadata\(update\)/);
  assert.match(source, /revisedFingerprintRequestRef/);
  assert.match(
    source,
    /loadAudioDuration\(\s*nextUrl,\s*guardedDuration\s*\)/
  );
  assert.match(
    source,
    /loadAudioHealthCheck\(\s*nextUrl,\s*guardedAnalysis,\s*controller\.signal\s*\)/
  );
});