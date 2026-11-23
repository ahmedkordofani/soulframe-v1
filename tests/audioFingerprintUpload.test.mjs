import test from "node:test";
import assert from "node:assert/strict";

import {
  applyAudioFingerprint,
} from "../src/listening/audioFingerprintUpload.js";

const file = { name: "Recording.wav", size: 100 };
const digestA = "a".repeat(64);
const digestB = "b".repeat(64);

function makeState(initial) {
  let current = initial;

  return {
    update(fn) {
      current = fn(current);
    },
    get() {
      return current;
    },
  };
}

test("adds a valid SHA-256 without losing duration", async () => {
  const state = makeState({
    ...file,
    duration: 237,
    sha256Status: "pending",
  });

  const result = await applyAudioFingerprint(
    file,
    state.update,
    () => true,
    async () => digestA
  );

  assert.equal(result, "ready");
  assert.equal(state.get().sha256, digestA);
  assert.equal(state.get().duration, 237);
  assert.equal(state.get().sha256Status, "ready");
});

test("ignores a completed fingerprint from an old upload", async () => {
  const state = makeState({
    ...file,
    sha256Status: "pending",
  });

  const result = await applyAudioFingerprint(
    file,
    state.update,
    () => false,
    async () => digestA
  );

  assert.equal(result, "stale");
  assert.equal(state.get().sha256, undefined);
});

test("newer upload wins when fingerprints finish out of order", async () => {
  const state = makeState({
    ...file,
    sha256Status: "pending",
  });

  let generation = 1;
  let resolveOld;
  let resolveNew;

  const oldDigest = new Promise((resolve) => {
    resolveOld = resolve;
  });

  const newDigest = new Promise((resolve) => {
    resolveNew = resolve;
  });

  const oldRequest = applyAudioFingerprint(
    file,
    state.update,
    () => generation === 1,
    () => oldDigest
  );

  generation = 2;

  const newRequest = applyAudioFingerprint(
    file,
    state.update,
    () => generation === 2,
    () => newDigest
  );

  resolveNew(digestB);
  assert.equal(await newRequest, "ready");

  resolveOld(digestA);
  assert.equal(await oldRequest, "stale");

  assert.equal(state.get().sha256, digestB);
});

test("does not attach a hash to different metadata", async () => {
  const state = makeState({
    name: "Another.wav",
    size: 200,
  });

  await applyAudioFingerprint(
    file,
    state.update,
    () => true,
    async () => digestA
  );

  assert.equal(state.get().sha256, undefined);
});

test("handles fingerprint failure without losing metadata", async () => {
  const state = makeState({
    ...file,
    duration: 237,
    sha256Status: "pending",
  });

  const result = await applyAudioFingerprint(
    file,
    state.update,
    () => true,
    async () => {
      throw new Error("File read failed");
    }
  );

  assert.equal(result, "unavailable");
  assert.equal(state.get().duration, 237);
  assert.equal(state.get().sha256Status, "unavailable");
  assert.equal(state.get().sha256, undefined);
});

test("rejects an invalid digest without storing it", async () => {
  const state = makeState({ ...file });

  const result = await applyAudioFingerprint(
    file,
    state.update,
    () => true,
    async () => "invalid"
  );

  assert.equal(result, "unavailable");
  assert.equal(state.get().sha256, undefined);
});

test("handles missing files safely", async () => {
  const state = makeState(null);

  const result = await applyAudioFingerprint(
    null,
    state.update,
    () => true
  );

  assert.equal(result, "no-file");
  assert.equal(state.get(), null);
});