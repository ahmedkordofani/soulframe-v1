import test from "node:test";
import assert from "node:assert/strict";
import { measurePcm16SourcePeak } from "../src/analysis/pcm16SourcePeak.js";

function makeWav({
  samples = [0, 16384, 0, -16384],
  channels = 2,
  sampleRate = 44100,
  formatCode = 1,
  bitDepth = 16,
  junk = false,
} = {}) {
  const extra = junk ? 12 : 0;
  const size = 44 + samples.length * 2 + extra;
  const buffer = new ArrayBuffer(size);
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);

  function tag(offset, text) {
    for (let index = 0; index < text.length; index += 1) {
      bytes[offset + index] = text.charCodeAt(index);
    }
  }

  tag(0, "RIFF");
  view.setUint32(4, size - 8, true);
  tag(8, "WAVE");

  let fmt = 12;

  if (junk) {
    tag(12, "JUNK");
    view.setUint32(16, 3, true);
    bytes.set([1, 2, 3], 20);
    fmt = 24;
  }

  tag(fmt, "fmt ");
  view.setUint32(fmt + 4, 16, true);
  view.setUint16(fmt + 8, formatCode, true);
  view.setUint16(fmt + 10, channels, true);
  view.setUint32(fmt + 12, sampleRate, true);
  view.setUint32(fmt + 16, sampleRate * channels * bitDepth / 8, true);
  view.setUint16(fmt + 20, channels * bitDepth / 8, true);
  view.setUint16(fmt + 22, bitDepth, true);

  const data = fmt + 24;

  tag(data, "data");
  view.setUint32(data + 4, samples.length * 2, true);

  samples.forEach((sample, index) => {
    view.setInt16(data + 8 + index * 2, sample, true);
  });

  return buffer;
}

test("measures original PCM16 stereo sample peak", () => {
  const result = measurePcm16SourcePeak(makeWav());

  assert.equal(result.peak, 0.5);
  assert.equal(result.sampleRate, 44100);
  assert.equal(result.channels, 2);
  assert.equal(result.frames, 2);
});

test("negative full-scale PCM sample reaches zero dBFS", () => {
  const result = measurePcm16SourcePeak(
    makeWav({ samples: [0, -32768] })
  );

  assert.equal(result.peak, 1);
  assert.equal(result.peakDb, 0);
});

test("positive PCM16 maximum remains below zero dBFS", () => {
  const result = measurePcm16SourcePeak(
    makeWav({ samples: [0, 32767] })
  );

  assert.equal(result.peak, 32767 / 32768);
  assert.ok(result.peakDb < 0);
});

test("checks samples across both stereo channels", () => {
  const result = measurePcm16SourcePeak(
    makeWav({ samples: [0, 32767, 0, 0] })
  );

  assert.equal(result.peak, 32767 / 32768);
});

test("silent PCM has zero peak without infinite decibel values", () => {
  const result = measurePcm16SourcePeak(
    makeWav({ samples: [0, 0, 0, 0] })
  );

  assert.equal(result.peak, 0);
  assert.equal(result.peakDb, null);
});

test("skips padded metadata chunks", () => {
  const result = measurePcm16SourcePeak(
    makeWav({ junk: true })
  );

  assert.equal(result.peak, 0.5);
});

test("rejects unsupported WAV encoding", () => {
  assert.equal(
    measurePcm16SourcePeak(makeWav({ formatCode: 3 })),
    null
  );
});

test("rejects unsupported PCM bit depth", () => {
  assert.equal(
    measurePcm16SourcePeak(makeWav({ bitDepth: 24 })),
    null
  );
});

test("rejects incomplete stereo frames", () => {
  assert.equal(
    measurePcm16SourcePeak(makeWav({ samples: [1, 2, 3] })),
    null
  );
});

test("rejects truncated source data", () => {
  assert.equal(
    measurePcm16SourcePeak(makeWav().slice(0, 25)),
    null
  );
});

test("rejects non-WAV input", () => {
  assert.equal(
    measurePcm16SourcePeak(new ArrayBuffer(44)),
    null
  );
});

test("rejects empty audio data", () => {
  assert.equal(
    measurePcm16SourcePeak(makeWav({ samples: [] })),
    null
  );
});

test("requires an ArrayBuffer", () => {
  assert.throws(
    () => measurePcm16SourcePeak(null),
    TypeError
  );
});