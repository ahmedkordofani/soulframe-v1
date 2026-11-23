import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";

import {
  computeAudioSha256,
  MAX_AUDIO_FINGERPRINT_BYTES,
} from "../src/listening/audioFingerprint.js";

const options = {
  subtle: webcrypto.subtle,
};

function makeFile(content, name = "Recording.wav") {
  const bytes = new TextEncoder().encode(content);

  return {
    name,
    size: bytes.byteLength,
    async arrayBuffer() {
      return bytes.slice().buffer;
    },
  };
}

test("computes the known SHA-256 digest", async () => {
  const hash = await computeAudioSha256(
    makeFile("abc"),
    options
  );

  assert.equal(
    hash,
    "ba7816bf8f01cfea414140de5dae2223" +
    "b00361a396177a9cb410ff61f20015ad"
  );
});

test("produces a 64-character hexadecimal digest", async () => {
  const hash = await computeAudioSha256(
    makeFile("SoulFrame audio evidence"),
    options
  );

  assert.match(hash, /^[a-f0-9]{64}$/);
});

test("identical bytes produce identical fingerprints", async () => {
  const first = await computeAudioSha256(
    makeFile("same audio", "Original.wav"),
    options
  );

  const second = await computeAudioSha256(
    makeFile("same audio", "Renamed.wav"),
    options
  );

  assert.equal(first, second);
});

test("different bytes of equal size produce different fingerprints", async () => {
  const first = await computeAudioSha256(
    makeFile("audio-A"),
    options
  );

  const second = await computeAudioSha256(
    makeFile("audio-B"),
    options
  );

  assert.notEqual(first, second);
});

test("rejects an empty file", async () => {
  await assert.rejects(
    () => computeAudioSha256(makeFile(""), options),
    /non-empty audio file/
  );
});

test("rejects invalid file objects", async () => {
  await assert.rejects(
    () => computeAudioSha256(null, options),
    /non-empty audio file/
  );
});

test("rejects oversized files before reading", async () => {
  let readAttempted = false;

  const file = {
    size: MAX_AUDIO_FINGERPRINT_BYTES + 1,
    async arrayBuffer() {
      readAttempted = true;
      return new ArrayBuffer(0);
    },
  };

  await assert.rejects(
    () => computeAudioSha256(file, options),
    /size limit/
  );

  assert.equal(readAttempted, false);
});

test("rejects an incorrect file byte count", async () => {
  const file = {
    size: 100,
    async arrayBuffer() {
      return new ArrayBuffer(10);
    },
  };

  await assert.rejects(
    () => computeAudioSha256(file, options),
    /declared size/
  );
});

test("fails safely when secure hashing is unavailable", async () => {
  await assert.rejects(
    () => computeAudioSha256(
      makeFile("audio"),
      { subtle: null }
    ),
    /unavailable/
  );
});

test("propagates a failed file read", async () => {
  const file = {
    size: 10,
    async arrayBuffer() {
      throw new Error("File read failed.");
    },
  };

  await assert.rejects(
    () => computeAudioSha256(file, options),
    /File read failed/
  );
});