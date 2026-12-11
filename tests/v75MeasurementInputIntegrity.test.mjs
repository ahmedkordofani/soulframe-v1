import test from "node:test";
import assert from "node:assert/strict";

import {
  measureAudioBuffer,
} from "../src/analysis/audioMeasurements.js";

import {
  makeAudioFixture,
  sineSamples,
} from "./fixtures/v75AudioFixtures.mjs";

function rawBuffer(...channels) {
  return {
    numberOfChannels: channels.length,

    getChannelData(index) {
      return channels[index];
    },
  };
}

test("invalid decoded buffer structures are rejected", () => {
  for (const buffer of [
    null,
    {},
    { numberOfChannels: 0 },
    { numberOfChannels: -1 },
    { numberOfChannels: 1.5 },
    { numberOfChannels: 1 },
  ]) {
    assert.throws(
      () => measureAudioBuffer(buffer),
      TypeError
    );
  }
});

test("empty audio channels are rejected rather than classified as silence", () => {
  for (const channels of [
    [new Float32Array(0)],
    [new Float32Array(0), new Float32Array(0)],
  ]) {
    assert.throws(
      () => measureAudioBuffer(rawBuffer(...channels)),
      {
        name: "RangeError",
        message: "Audio buffer cannot be empty.",
      }
    );
  }
});

test("missing and malformed channel data are rejected", () => {
  for (const invalid of [
    null,
    undefined,
    {},
    { length: -1 },
    { length: 1.5 },
    { length: Infinity },
    { length: "4" },
  ]) {
    assert.throws(
      () => measureAudioBuffer(
        rawBuffer(invalid)
      ),
      {
        name: "TypeError",
        message: "Valid audio channel data is required.",
      }
    );

    assert.throws(
      () => measureAudioBuffer(
        rawBuffer(
          Float32Array.from([0.5]),
          invalid
        )
      ),
      TypeError
    );
  }
});

test("unequal channel lengths remain invalid", () => {
  assert.throws(
    () => measureAudioBuffer(
      rawBuffer(
        Float32Array.from([0.5, -0.5]),
        Float32Array.from([0.25])
      )
    ),
    RangeError
  );
});

test("non-finite samples in any channel are rejected", () => {
  const valid = Float32Array.from([
    0.5, -0.5, 0.25, -0.25,
  ]);

  for (const invalid of [
    NaN,
    Infinity,
    -Infinity,
  ]) {
    const corrupted = Float32Array.from(valid);

    corrupted[corrupted.length - 1] = invalid;

    for (const channels of [
      [corrupted],
      [valid, corrupted],
      [corrupted, valid],
      [valid, valid, corrupted],
    ]) {
      assert.throws(
        () => measureAudioBuffer(
          rawBuffer(...channels)
        ),
        {
          name: "RangeError",
          message: "Audio samples must be finite.",
        }
      );
    }
  }
});

test("missing and nonnumeric sample values are not silently coerced", () => {
  for (const samples of [
    [0.5, undefined],
    [0.5, null],
    [0.5, "0.25"],
    [0.5, , -0.5],
  ]) {
    assert.throws(
      () => measureAudioBuffer(
        rawBuffer(samples)
      ),
      RangeError
    );
  }
});

test("valid silence and single-frame recordings remain measurable", () => {
  const silence = measureAudioBuffer(
    makeAudioFixture([
      new Float32Array(128),
      new Float32Array(128),
    ])
  );

  for (const value of Object.values(silence)) {
    assert.equal(value, 0);
  }

  const single = measureAudioBuffer(
    makeAudioFixture([[-0.75]])
  );

  assert.equal(single.peak, 0.75);
  assert.equal(single.rms, 0.75);
  assert.equal(single.dynamicRange, 0);
  assert.equal(single.brightnessScore, 0);
  assert.equal(single.zeroCrossingRate, 0);
  assert.equal(single.textureMovement, 0);
});

test("above-full-scale decoded samples remain valid measurements", () => {
  const result = measureAudioBuffer(
    makeAudioFixture([
      [1.25, -1.5, 0, 0],
    ])
  );

  assert.equal(result.peak, 1.5);

  const expectedRms = Math.sqrt(
    (1.25 ** 2 + 1.5 ** 2) / 4
  );

  assert.ok(
    Math.abs(result.rms - expectedRms) < 1e-12
  );

  for (const value of Object.values(result)) {
    assert.ok(Number.isFinite(value));
  }
});

test("valid measurement inputs are not modified", () => {
  const samples = sineSamples({
    amplitude: 0.5,
    frames: 12000,
  });

  const fixture = makeAudioFixture([samples]);
  const channel = fixture.getChannelData(0);
  const before = channel.slice();

  const first = measureAudioBuffer(fixture);
  const second = measureAudioBuffer(fixture);

  assert.deepEqual(channel, before);
  assert.deepEqual(first, second);
});
