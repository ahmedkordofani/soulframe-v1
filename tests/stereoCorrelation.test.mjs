import test from "node:test";
import assert from "node:assert/strict";
import { measureStereoCorrelation } from "../src/analysis/stereoCorrelation.js";

function makeBuffer(...arrays) {
  const channels = arrays.map((samples) => Float32Array.from(samples));

  return {
    numberOfChannels: channels.length,
    getChannelData(index) {
      return channels[index];
    },
  };
}

test("identical stereo waveforms correlate at +1", () => {
  const result = measureStereoCorrelation(
    makeBuffer([0.5, -0.5, 0.25], [0.5, -0.5, 0.25])
  );

  assert.equal(result.status, "measured");
  assert.ok(Math.abs(result.correlation - 1) < 1e-12);
});

test("opposite-polarity waveforms correlate at -1", () => {
  const result = measureStereoCorrelation(
    makeBuffer([0.5, -0.5], [-0.5, 0.5])
  );

  assert.ok(Math.abs(result.correlation + 1) < 1e-12);
});

test("orthogonal stereo signals correlate at zero", () => {
  const result = measureStereoCorrelation(
    makeBuffer([1, 0, -1, 0], [0, 1, 0, -1])
  );

  assert.equal(result.correlation, 0);
});

test("swapping channels preserves correlation", () => {
  const left = [0.5, 0.1, -0.25];
  const right = [0.2, -0.4, 0.1];

  const first = measureStereoCorrelation(makeBuffer(left, right));
  const swapped = measureStereoCorrelation(makeBuffer(right, left));

  assert.ok(Math.abs(first.correlation - swapped.correlation) < 1e-12);
});

test("partially correlated signals produce an intermediate value", () => {
  const result = measureStereoCorrelation(
    makeBuffer([1, 0], [1, 1])
  );

  assert.ok(Math.abs(result.correlation - Math.SQRT1_2) < 1e-12);
});

test("mono audio has no stereo correlation", () => {
  const result = measureStereoCorrelation(makeBuffer([0.5, -0.5]));

  assert.equal(result.status, "not-applicable");
  assert.equal(result.correlation, null);
});

test("multichannel audio is not classified as stereo", () => {
  const result = measureStereoCorrelation(
    makeBuffer([1, -1], [1, -1], [1, -1])
  );

  assert.equal(result.channelCount, 3);
  assert.equal(result.status, "not-applicable");
  assert.equal(result.correlation, null);
});

test("silent stereo audio produces no invented correlation", () => {
  const result = measureStereoCorrelation(
    makeBuffer([0, 0], [0, 0])
  );

  assert.equal(result.status, "silent");
  assert.equal(result.correlation, null);
});

test("one silent stereo channel is identified", () => {
  const result = measureStereoCorrelation(
    makeBuffer([0.5, -0.5], [0, 0])
  );

  assert.equal(result.status, "one-channel-silent");
  assert.equal(result.correlation, null);
});

test("unequal channel lengths are rejected", () => {
  assert.throws(
    () => measureStereoCorrelation(makeBuffer([1, 0], [1])),
    RangeError
  );
});

test("empty audio is rejected", () => {
  assert.throws(
    () => measureStereoCorrelation(makeBuffer([], [])),
    RangeError
  );
});

test("non-finite samples are rejected", () => {
  assert.throws(
    () => measureStereoCorrelation(makeBuffer([1, NaN], [1, 0])),
    RangeError
  );
});

test("missing audio buffers are rejected", () => {
  assert.throws(
    () => measureStereoCorrelation(null),
    TypeError
  );
});