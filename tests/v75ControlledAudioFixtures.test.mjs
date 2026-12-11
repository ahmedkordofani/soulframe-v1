import test from "node:test";
import assert from "node:assert/strict";

import {
  makeAudioFixture,
  sineSamples,
  makePcm16WavFixture,
} from "./fixtures/v75AudioFixtures.mjs";

function assertClose(actual, expected, tolerance = 1e-7) {
  assert.ok(
    Number.isFinite(actual) &&
      Math.abs(actual - expected) <= tolerance,
    `Expected ${expected}, received ${actual}`
  );
}

test("audio fixtures preserve channels, frames and duration", () => {
  const left = Float32Array.from([0.5, -0.5, 0, 0]);
  const right = Float32Array.from([0.25, -0.25, 0, 0]);

  const fixture = makeAudioFixture(
    [left, right],
    48000
  );

  assert.equal(fixture.numberOfChannels, 2);
  assert.equal(fixture.sampleRate, 48000);
  assert.equal(fixture.length, 4);
  assert.equal(fixture.duration, 4 / 48000);

  assert.deepEqual(fixture.getChannelData(0), left);
  assert.deepEqual(fixture.getChannelData(1), right);

  left[0] = 0;

  assert.equal(fixture.getChannelData(0)[0], 0.5);
  assert.throws(() => fixture.getChannelData(2), RangeError);
});

test("sine fixtures reproduce known quarter-cycle samples", () => {
  const samples = sineSamples({
    frequency: 11025,
    amplitude: 0.5,
    sampleRate: 44100,
    frames: 8,
  });

  const expected = [
    0, 0.5, 0, -0.5,
    0, 0.5, 0, -0.5,
  ];

  expected.forEach((sample, index) => {
    assertClose(samples[index], sample);
  });
});

test("one-second sine fixtures retain exact frame counts", () => {
  const samples = sineSamples();

  assert.equal(samples.length, 44100);

  assertClose(samples[0], 0);
  assertClose(samples[25], 0.5);
  assertClose(samples[50], 0);
  assertClose(samples[75], -0.5);
  assertClose(samples[100], 0);

  assert.deepEqual(samples, sineSamples());

  const fixture = makeAudioFixture([samples]);

  assert.equal(fixture.duration, 1);
});

test("phase-offset and silent fixtures have known values", () => {
  const shifted = sineSamples({
    frequency: 11025,
    amplitude: 0.5,
    frames: 4,
    phase: Math.PI / 2,
  });

  const expected = [0.5, 0, -0.5, 0];

  expected.forEach((sample, index) => {
    assertClose(shifted[index], sample);
  });

  const silent = sineSamples({
    amplitude: 0,
    frames: 100,
  });

  assert.ok(silent.every((sample) => sample === 0));
});

test("PCM16 fixture contains exact header and interleaved samples", () => {
  const wav = makePcm16WavFixture(
    [
      [16384, -32768],
      [-8192, 32767],
    ],
    48000
  );

  const view = new DataView(wav);
  const bytes = new Uint8Array(wav);

  assert.equal(wav.byteLength, 52);

  assert.equal(
    String.fromCharCode(...bytes.slice(0, 4)),
    "RIFF"
  );

  assert.equal(view.getUint32(4, true), 44);

  assert.equal(
    String.fromCharCode(...bytes.slice(8, 12)),
    "WAVE"
  );

  assert.equal(view.getUint16(20, true), 1);
  assert.equal(view.getUint16(22, true), 2);
  assert.equal(view.getUint32(24, true), 48000);
  assert.equal(view.getUint32(28, true), 192000);
  assert.equal(view.getUint16(32, true), 4);
  assert.equal(view.getUint16(34, true), 16);
  assert.equal(view.getUint32(40, true), 8);

  assert.deepEqual(
    [44, 46, 48, 50].map(
      (offset) => view.getInt16(offset, true)
    ),
    [16384, -8192, -32768, 32767]
  );
});

test("fixture generators reject invalid inputs", () => {
  assert.throws(
    () => makeAudioFixture([]),
    TypeError
  );

  assert.throws(
    () => makeAudioFixture([[0], [0, 1]]),
    RangeError
  );

  assert.throws(
    () => makeAudioFixture([[NaN]]),
    RangeError
  );

  assert.throws(
    () => sineSamples({ frequency: 22050 }),
    RangeError
  );

  assert.throws(
    () => sineSamples({ frames: 0 }),
    RangeError
  );

  assert.throws(
    () => makePcm16WavFixture([[32768]]),
    RangeError
  );

  assert.throws(
    () => makePcm16WavFixture([[0.5]]),
    RangeError
  );

  assert.throws(
    () => makePcm16WavFixture([[]]),
    RangeError
  );
});
