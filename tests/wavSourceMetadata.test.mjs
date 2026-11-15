import test from "node:test";
import assert from "node:assert/strict";
import { parseWavSourceMetadata } from "../src/analysis/wavSourceMetadata.js";

function makeWav({
  sampleRate = 44100,
  channels = 2,
  bitDepth = 16,
  formatCode = 1,
  junk = false,
} = {}) {
  const extra = junk ? 12 : 0;
  const buffer = new ArrayBuffer(44 + extra);
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);

  function writeTag(offset, text) {
    for (let i = 0; i < text.length; i += 1) {
      bytes[offset + i] = text.charCodeAt(i);
    }
  }

  writeTag(0, "RIFF");
  view.setUint32(4, buffer.byteLength - 8, true);
  writeTag(8, "WAVE");

  let fmt = 12;

  if (junk) {
    writeTag(12, "JUNK");
    view.setUint32(16, 3, true);
    bytes.set([1, 2, 3], 20);
    fmt = 24;
  }

  writeTag(fmt, "fmt ");
  view.setUint32(fmt + 4, 16, true);
  view.setUint16(fmt + 8, formatCode, true);
  view.setUint16(fmt + 10, channels, true);
  view.setUint32(fmt + 12, sampleRate, true);
  view.setUint32(
    fmt + 16,
    sampleRate * channels * bitDepth / 8,
    true
  );
  view.setUint16(fmt + 20, channels * bitDepth / 8, true);
  view.setUint16(fmt + 22, bitDepth, true);

  writeTag(fmt + 24, "data");
  view.setUint32(fmt + 28, 0, true);

  return buffer;
}

test("reads the actual 44.1 kHz 16-bit stereo WAV format", () => {
  assert.deepEqual(parseWavSourceMetadata(makeWav()), {
    container: "WAV",
    encoding: "PCM",
    sampleRate: 44100,
    bitDepth: 16,
    channels: 2,
  });
});

test("reads a 48 kHz 24-bit mono WAV header", () => {
  const result = parseWavSourceMetadata(makeWav({
    sampleRate: 48000,
    channels: 1,
    bitDepth: 24,
  }));

  assert.equal(result.sampleRate, 48000);
  assert.equal(result.bitDepth, 24);
  assert.equal(result.channels, 1);
});

test("reads IEEE floating-point WAV metadata", () => {
  const result = parseWavSourceMetadata(makeWav({
    formatCode: 3,
    bitDepth: 32,
  }));

  assert.equal(result.encoding, "IEEE float");
});

test("skips correctly padded metadata chunks", () => {
  const result = parseWavSourceMetadata(makeWav({ junk: true }));
  assert.equal(result.sampleRate, 44100);
});

test("rejects unsupported compressed WAV format", () => {
  assert.equal(
    parseWavSourceMetadata(makeWav({ formatCode: 6 })),
    null
  );
});

test("does not mistake non-WAV files for WAV", () => {
  assert.equal(
    parseWavSourceMetadata(new ArrayBuffer(32)),
    null
  );
});

test("rejects incomplete WAV headers", () => {
  const truncated = makeWav().slice(0, 25);
  assert.equal(parseWavSourceMetadata(truncated), null);
});

test("rejects invalid source sample rates", () => {
  assert.equal(
    parseWavSourceMetadata(makeWav({ sampleRate: 0 })),
    null
  );
});

test("rejects missing input buffers", () => {
  assert.throws(
    () => parseWavSourceMetadata(null),
    TypeError
  );
});