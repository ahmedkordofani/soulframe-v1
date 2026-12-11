import test from "node:test";
import assert from "node:assert/strict";

import {
  makeAudioFixture,
  sineSamples,
} from "./fixtures/v75AudioFixtures.mjs";

import {
  measureAudioBuffer,
} from "../src/analysis/audioMeasurements.js";

import {
  amplitudeToDb,
} from "../src/analysis/audioAnalysis.js";

function assertClose(
  actual,
  expected,
  tolerance = 1e-7,
  label = "Measurement"
) {
  assert.ok(
    Number.isFinite(actual),
    `${label} must be finite`
  );

  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `${label}: expected ${expected}, received ${actual}`
  );
}

test("sine wave peak and RMS match analytical references", () => {
  for (const amplitude of [1, 0.5, 0.25, 0.125]) {
    const samples = sineSamples({
      frequency: 441,
      amplitude,
      frames: 44100,
    });

    const result = measureAudioBuffer(
      makeAudioFixture([samples])
    );

    assertClose(
      result.peak,
      amplitude,
      1e-7,
      "Sine peak"
    );

    assertClose(
      result.rms,
      amplitude / Math.sqrt(2),
      1e-7,
      "Sine RMS"
    );
  }
});

test("linear gain scales peak and RMS proportionally", () => {
  const original = sineSamples({
    amplitude: 0.25,
  });

  const amplified = Float32Array.from(
    original,
    (sample) => sample * 2
  );

  const before = measureAudioBuffer(
    makeAudioFixture([original])
  );

  const after = measureAudioBuffer(
    makeAudioFixture([amplified])
  );

  assertClose(after.peak, before.peak * 2);
  assertClose(after.rms, before.rms * 2);

  assertClose(
    20 * Math.log10(after.peak / before.peak),
    6.020599913279624,
    1e-9,
    "Peak gain in decibels"
  );

  assertClose(
    20 * Math.log10(after.rms / before.rms),
    6.020599913279624,
    1e-9,
    "RMS gain in decibels"
  );
});

test("polarity inversion preserves amplitude measurements", () => {
  const original = sineSamples({
    amplitude: 0.75,
  });

  const inverted = Float32Array.from(
    original,
    (sample) => -sample
  );

  const before = measureAudioBuffer(
    makeAudioFixture([original])
  );

  const after = measureAudioBuffer(
    makeAudioFixture([inverted])
  );

  assertClose(after.peak, before.peak);
  assertClose(after.rms, before.rms);

  assertClose(
    after.dynamicRange,
    before.dynamicRange
  );
});

test("multichannel RMS reflects all channel samples", () => {
  const amplitudes = [0.25, 0.5, 0.75];

  const channels = amplitudes.map((amplitude) =>
    Float32Array.from(
      { length: 12000 },
      (_, index) =>
        index % 2 === 0
          ? amplitude
          : -amplitude
    )
  );

  const result = measureAudioBuffer(
    makeAudioFixture(channels)
  );

  const expectedRms = Math.sqrt(
    (0.0625 + 0.25 + 0.5625) / 3
  );

  assertClose(result.peak, 0.75);
  assertClose(result.rms, expectedRms);

  assertClose(
    result.dynamicRange,
    0,
    1e-9,
    "Constant block-level energy"
  );
});

test("late transient and above-full-scale samples are retained", () => {
  const frames = 44101;
  const samples = new Float32Array(frames);

  samples[frames - 1] = -1.25;

  const result = measureAudioBuffer(
    makeAudioFixture([samples])
  );

  assertClose(result.peak, 1.25);

  assertClose(
    result.rms,
    1.25 / Math.sqrt(frames),
    1e-9,
    "Sparse transient RMS"
  );

  assert.ok(result.peak > 1);
  assert.equal(amplitudeToDb(result.peak), "1.9 dB");
});

test("controlled amplitude contrast matches block RMS spread", () => {
  const frames = 12000;

  const samples = Float32Array.from(
    { length: frames },
    (_, index) => {
      const amplitude = index < frames / 2
        ? 0.125
        : 0.625;

      return index % 2 === 0
        ? amplitude
        : -amplitude;
    }
  );

  const result = measureAudioBuffer(
    makeAudioFixture([samples])
  );

  assertClose(result.peak, 0.625);

  assertClose(
    result.rms,
    Math.sqrt((0.125 ** 2 + 0.625 ** 2) / 2)
  );

  assertClose(
    result.dynamicRange,
    0.5,
    1e-9,
    "Non-silent block RMS spread"
  );
});

test("silent blocks are excluded from the existing dynamics spread", () => {
  const frames = 12000;

  const samples = Float32Array.from(
    { length: frames },
    (_, index) => {
      if (index < frames / 2) return 0;

      return index % 2 === 0
        ? 0.5
        : -0.5;
    }
  );

  const result = measureAudioBuffer(
    makeAudioFixture([samples])
  );

  assertClose(result.peak, 0.5);

  assertClose(
    result.rms,
    0.5 / Math.sqrt(2)
  );

  assertClose(
    result.dynamicRange,
    0,
    1e-9,
    "Existing non-silent block convention"
  );
});

test("amplitude-to-decibel formatting preserves reference levels", () => {
  const references = [
    [1, "0.0 dB"],
    [0.5, "-6.0 dB"],
    [0.25, "-12.0 dB"],
    [0.1, "-20.0 dB"],
    [0.01, "-40.0 dB"],
    [1.25, "1.9 dB"],
    [0, `-${String.fromCharCode(0x221e)} dB`],
  ];

  for (const [amplitude, expected] of references) {
    assert.equal(
      amplitudeToDb(amplitude),
      expected
    );
  }
});
