import test from "node:test";
import assert from "node:assert/strict";
import { measureStereoBalance } from "../src/analysis/stereoBalance.js";

function makeBuffer(...arrays) {
  const channels = arrays.map((samples) => Float32Array.from(samples));

  return {
    numberOfChannels: channels.length,
    getChannelData(index) {
      return channels[index];
    },
  };
}

test("balanced stereo measures zero dB difference", () => {
  const result = measureStereoBalance(
    makeBuffer([0.5, -0.5], [0.5, -0.5])
  );

  assert.equal(result.status, "measured");
  assert.equal(result.balanceDb, 0);
});

test("left channel twice as loud measures approximately +6 dB", () => {
  const result = measureStereoBalance(
    makeBuffer([0.5, -0.5], [0.25, -0.25])
  );

  assert.ok(Math.abs(result.balanceDb - 6.0206) < 0.001);
  assert.ok(result.leftRms > result.rightRms);
});

test("swapping channels reverses the balance direction", () => {
  const result = measureStereoBalance(
    makeBuffer([0.25, -0.25], [0.5, -0.5])
  );

  assert.ok(Math.abs(result.balanceDb + 6.0206) < 0.001);
});

test("mono audio has no stereo balance value", () => {
  const result = measureStereoBalance(
    makeBuffer([0.5, -0.5])
  );

  assert.equal(result.channelCount, 1);
  assert.equal(result.status, "not-applicable");
  assert.equal(result.balanceDb, null);
});

test("a silent channel does not produce an infinite dB value", () => {
  const result = measureStereoBalance(
    makeBuffer([0.5, -0.5], [0, 0])
  );

  assert.equal(result.status, "one-channel-silent");
  assert.equal(result.balanceDb, null);
  assert.equal(result.rightRms, 0);
});

test("completely silent stereo audio is identified", () => {
  const result = measureStereoBalance(
    makeBuffer([0, 0], [0, 0])
  );

  assert.equal(result.status, "silent");
  assert.equal(result.balanceDb, null);
});

test("multichannel audio retains channel RMS without stereo claims", () => {
  const result = measureStereoBalance(
    makeBuffer([0.5, -0.5], [0.25, -0.25], [0.1, -0.1])
  );

  assert.equal(result.channelRms.length, 3);
  assert.equal(result.status, "not-applicable");
  assert.equal(result.balanceDb, null);
});

test("invalid channel lengths are rejected", () => {
  assert.throws(
    () => measureStereoBalance(makeBuffer([0, 1], [0])),
    RangeError
  );
});

test("empty audio is rejected", () => {
  assert.throws(
    () => measureStereoBalance(makeBuffer([], [])),
    RangeError
  );
});