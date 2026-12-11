import test from "node:test";
import assert from "node:assert/strict";

import {
  makeAudioFixture,
  sineSamples,
} from "./fixtures/v75AudioFixtures.mjs";

import {
  measureAudioBuffer,
} from "../src/analysis/audioMeasurements.js";

function assertClose(
  actual,
  expected,
  tolerance = 1e-7
) {
  assert.ok(
    Number.isFinite(actual),
    "Measurement must be finite"
  );

  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `Expected ${expected}, received ${actual}`
  );
}

function measure(samples, sampleRate = 44100) {
  return measureAudioBuffer(
    makeAudioFixture([samples], sampleRate)
  );
}

test("constant and alternating signals distinguish energy from sample movement", () => {
  const frames = 12000;

  const constant = new Float32Array(frames).fill(0.5);

  const alternating = Float32Array.from(
    { length: frames },
    (_, index) =>
      index % 2 === 0 ? 0.5 : -0.5
  );

  const steady = measure(constant);
  const moving = measure(alternating);

  assertClose(steady.peak, moving.peak);
  assertClose(steady.rms, moving.rms);

  assertClose(steady.brightnessScore, 0);
  assertClose(steady.zeroCrossingRate, 0);
  assertClose(steady.textureMovement, 0);

  assertClose(
    moving.brightnessScore,
    (frames - 1) / (2 * frames)
  );

  assertClose(
    moving.zeroCrossingRate,
    (frames - 1) / frames
  );

  assertClose(moving.textureMovement, 1);
});

test("zero-crossing proxy counts transitions into and out of exact zero", () => {
  const result = measure(
    [0, 0.5, 0, -0.5, 0]
  );

  assertClose(
    result.zeroCrossingRate,
    4 / 5
  );

  assertClose(result.brightnessScore, 0.5);
  assertClose(result.textureMovement, 1);
});

test("higher sine frequencies increase sample-transition proxies at a fixed rate", () => {
  const frequencies = [441, 4410, 11025];

  const results = frequencies.map((frequency) =>
    measure(
      sineSamples({
        frequency,
        amplitude: 0.5,
        phase: Math.PI / 7,
      })
    )
  );

  for (let index = 1; index < results.length; index += 1) {
    const previous = results[index - 1];
    const current = results[index];

    assert.ok(
      current.brightnessScore >
        previous.brightnessScore
    );

    assert.ok(
      current.zeroCrossingRate >
        previous.zeroCrossingRate
    );

    assertClose(
      current.rms,
      previous.rms
    );
  }
});

test("brightness normalization is gain-invariant above its numerical floor", () => {
  const original = Float32Array.from(
    { length: 12000 },
    (_, index) =>
      index % 2 === 0 ? 0.5 : -0.5
  );

  const baseline = measure(original);

  for (const gain of [0.125, 0.5, 2]) {
    const scaled = measure(
      Float32Array.from(
        original,
        (sample) => sample * gain
      )
    );

    assertClose(
      scaled.brightnessScore,
      baseline.brightnessScore
    );

    assertClose(
      scaled.zeroCrossingRate,
      baseline.zeroCrossingRate
    );
  }

  const veryQuiet = measure(
    Float32Array.from(
      original,
      (sample) => sample * 0.000002
    )
  );

  assertClose(
    veryQuiet.zeroCrossingRate,
    baseline.zeroCrossingRate
  );

  assert.ok(
    veryQuiet.brightnessScore <
      baseline.brightnessScore
  );

  assertClose(
    veryQuiet.brightnessScore,
    0.02 * 11999 / 12000
  );
});

test("sample-transition proxies depend on analysis sample rate", () => {
  const frequency = 441;

  const at44100 = measure(
    sineSamples({
      frequency,
      sampleRate: 44100,
      frames: 44100,
      phase: Math.PI / 7,
    }),
    44100
  );

  const at88200 = measure(
    sineSamples({
      frequency,
      sampleRate: 88200,
      frames: 88200,
      phase: Math.PI / 7,
    }),
    88200
  );

  assertClose(at44100.rms, at88200.rms);

  assert.ok(
    at44100.brightnessScore >
      at88200.brightnessScore
  );

  assert.ok(
    at44100.zeroCrossingRate >
      at88200.zeroCrossingRate
  );

  assert.ok(
    Math.abs(at44100.zeroCrossingRate - 0.02) <
      0.0001
  );

  assert.ok(
    Math.abs(at88200.zeroCrossingRate - 0.01) <
      0.0001
  );
});

test("a sustained pure sine can saturate the texture movement proxy", () => {
  const result = measure(
    sineSamples({
      frequency: 4410,
      amplitude: 0.5,
      phase: Math.PI / 7,
    })
  );

  assertClose(
    result.rms,
    0.5 / Math.sqrt(2)
  );

  assert.ok(result.zeroCrossingRate > 0.19);

  assertClose(result.textureMovement, 1);
});

test("amplitude variation alone contributes to texture movement", () => {
  const samples = Float32Array.from(
    { length: 12000 },
    (_, index) =>
      index < 6000 ? 0.125 : 0.625
  );

  const original = measure(samples);

  assertClose(original.zeroCrossingRate, 0);
  assertClose(original.dynamicRange, 0.5);
  assertClose(original.textureMovement, 0.5);

  const attenuated = measure(
    Float32Array.from(
      samples,
      (sample) => sample * 0.5
    )
  );

  assertClose(attenuated.zeroCrossingRate, 0);
  assertClose(attenuated.dynamicRange, 0.25);
  assertClose(attenuated.textureMovement, 0.25);
});

test("silent signals return finite zero-valued measurement proxies", () => {
  for (const frames of [1, 120, 44100]) {
    const result = measure(
      new Float32Array(frames)
    );

    for (const key of [
      "peak",
      "rms",
      "dynamicRange",
      "brightnessScore",
      "zeroCrossingRate",
      "textureMovement",
    ]) {
      assert.ok(Number.isFinite(result[key]));
      assertClose(result[key], 0);
    }
  }
});
