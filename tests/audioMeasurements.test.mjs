import test from "node:test";
import assert from "node:assert/strict";
import { measureAudioBuffer } from "../src/analysis/audioMeasurements.js";

function makeBuffer(...arrays) {
  const channels = arrays.map((array) => Float32Array.from(array));
  return {
    numberOfChannels: channels.length,
    getChannelData(index) {
      return channels[index];
    },
  };
}

test("mono measurements preserve sample peak and RMS", () => {
  const result = measureAudioBuffer(makeBuffer([0, 1, 0, -1]));

  assert.equal(result.peak, 1);
  assert.equal(result.rms, Math.sqrt(0.5));
});

test("stereo peak includes the right channel", () => {
  const result = measureAudioBuffer(
    makeBuffer([0, 0, 0, 0], [0, 1, 0, -1])
  );

  assert.equal(result.peak, 1);
  assert.equal(result.rms, 0.5);
});

test("swapping stereo channels does not change measurements", () => {
  const left = [0, 0.25, 0, -0.25];
  const right = [0, 0.9, 0, -0.9];

  assert.deepEqual(
    measureAudioBuffer(makeBuffer(left, right)),
    measureAudioBuffer(makeBuffer(right, left))
  );
});

test("identical stereo channels preserve mono measurements", () => {
  const samples = [0, 0.4, -0.2, 0.8, -0.4];
  const mono = measureAudioBuffer(makeBuffer(samples));
  const stereo = measureAudioBuffer(makeBuffer(samples, samples));

  for (const key of Object.keys(mono)) {
    assert.ok(Math.abs(mono[key] - stereo[key]) < 1e-10, key);
  }
});

test("silent audio produces finite measurements", () => {
  const result = measureAudioBuffer(
    makeBuffer([0, 0, 0], [0, 0, 0])
  );

  for (const value of Object.values(result)) {
    assert.ok(Number.isFinite(value));
    assert.equal(value, 0);
  }
});

test("unequal channel lengths are rejected", () => {
  assert.throws(
    () => measureAudioBuffer(makeBuffer([0, 1], [0])),
    RangeError
  );
});