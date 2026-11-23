import test from "node:test";
import assert from "node:assert/strict";

import {
  cleanAudioReference,
} from "../src/listening/producerBeforeAfterVerification.js";

const legacy = {
  name: "Wartime Relics.mp3",
  size: 12345678,
};

const hash = "a".repeat(64);

test("preserves legacy recording references", () => {
  assert.deepEqual(
    cleanAudioReference(legacy),
    legacy
  );
});

test("accepts valid SHA-256 recording fingerprints", () => {
  const reference = {
    ...legacy,
    sha256: hash,
  };

  assert.deepEqual(
    cleanAudioReference(reference),
    reference
  );
});

test("fingerprints survive JSON serialization", () => {
  const reference = cleanAudioReference({
    ...legacy,
    sha256: hash,
  });

  const restored = JSON.parse(
    JSON.stringify(reference)
  );

  assert.deepEqual(
    cleanAudioReference(restored),
    reference
  );
});

test("rejects uppercase fingerprint encoding", () => {
  assert.throws(
    () => cleanAudioReference({
      ...legacy,
      sha256: "A".repeat(64),
    }),
    /Invalid recording SHA-256/
  );
});

test("rejects non-hexadecimal fingerprints", () => {
  assert.throws(
    () => cleanAudioReference({
      ...legacy,
      sha256: "z".repeat(64),
    }),
    /Invalid recording SHA-256/
  );
});

test("rejects incomplete fingerprints", () => {
  assert.throws(
    () => cleanAudioReference({
      ...legacy,
      sha256: "a".repeat(63),
    }),
    /Invalid recording SHA-256/
  );
});

test("rejects null fingerprints when supplied", () => {
  assert.throws(
    () => cleanAudioReference({
      ...legacy,
      sha256: null,
    }),
    /Invalid recording SHA-256/
  );
});

test("retains existing recording metadata validation", () => {
  assert.throws(
    () => cleanAudioReference({
      name: "",
      size: 123,
      sha256: hash,
    }),
    /Invalid recording metadata/
  );

  assert.throws(
    () => cleanAudioReference({
      name: "Recording.wav",
      size: -1,
      sha256: hash,
    }),
    /Invalid recording metadata/
  );
});