import test from "node:test";
import assert from "node:assert/strict";

import {
  makeAudioFixture,
  sineSamples,
} from "./fixtures/v75AudioFixtures.mjs";

import {
  measureStereoBalance,
} from "../src/analysis/stereoBalance.js";

import {
  measureStereoCorrelation,
} from "../src/analysis/stereoCorrelation.js";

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

function measure(left, right, sampleRate = 44100) {
  const fixture = makeAudioFixture(
    [left, right],
    sampleRate
  );

  return {
    balance: measureStereoBalance(fixture),
    correlation: measureStereoCorrelation(fixture),
  };
}

test("identical stereo signals have balanced RMS and positive correlation", () => {
  const signal = sineSamples({
    amplitude: 0.5,
  });

  const { balance, correlation } = measure(
    signal,
    signal
  );

  assert.equal(balance.status, "measured");
  assert.equal(correlation.status, "measured");

  assertClose(balance.leftRms, 0.5 / Math.sqrt(2));
  assertClose(balance.rightRms, 0.5 / Math.sqrt(2));
  assertClose(balance.balanceDb, 0);
  assertClose(correlation.correlation, 1);
});

test("known stereo amplitude ratios match analytical decibel balance", () => {
  const left = sineSamples({
    amplitude: 0.5,
  });

  const right = sineSamples({
    amplitude: 0.125,
  });

  const forward = measure(left, right);
  const reversed = measure(right, left);

  assertClose(
    forward.balance.balanceDb,
    12.041199826559248
  );

  assertClose(
    reversed.balance.balanceDb,
    -12.041199826559248
  );

  assertClose(forward.correlation.correlation, 1);
  assertClose(reversed.correlation.correlation, 1);
});

test("controlled phase offsets match theoretical waveform correlation", () => {
  const left = sineSamples({
    amplitude: 0.5,
    frequency: 441,
  });

  const references = [
    [0, 1],
    [Math.PI / 3, 0.5],
    [Math.PI / 2, 0],
    [2 * Math.PI / 3, -0.5],
    [Math.PI, -1],
  ];

  for (const [phase, expected] of references) {
    const right = sineSamples({
      amplitude: 0.5,
      frequency: 441,
      phase,
    });

    const result = measure(left, right);

    assertClose(
      result.correlation.correlation,
      expected
    );

    assertClose(result.balance.balanceDb, 0);
  }
});

test("different integer-cycle frequencies are orthogonal over the fixture", () => {
  const left = sineSamples({
    frequency: 441,
    amplitude: 0.5,
  });

  const right = sineSamples({
    frequency: 882,
    amplitude: 0.5,
  });

  const result = measure(left, right);

  assertClose(result.balance.balanceDb, 0);
  assertClose(result.correlation.correlation, 0);
});

test("common gain changes preserve balance and waveform correlation", () => {
  const left = sineSamples({
    amplitude: 0.5,
  });

  const right = sineSamples({
    amplitude: 0.25,
    phase: Math.PI / 3,
  });

  const original = measure(left, right);

  for (const gain of [0.125, 0.5, 2]) {
    const scaled = measure(
      Float32Array.from(
        left,
        (sample) => sample * gain
      ),
      Float32Array.from(
        right,
        (sample) => sample * gain
      )
    );

    assertClose(
      scaled.balance.balanceDb,
      original.balance.balanceDb
    );

    assertClose(
      scaled.correlation.correlation,
      original.correlation.correlation
    );

    assertClose(
      scaled.balance.leftRms,
      original.balance.leftRms * gain
    );
  }
});

test("silent stereo channels do not produce fabricated numeric results", () => {
  const signal = sineSamples({
    amplitude: 0.5,
  });

  const silence = new Float32Array(signal.length);

  const silent = measure(silence, silence);

  assert.equal(silent.balance.status, "silent");
  assert.equal(silent.balance.balanceDb, null);

  assert.equal(
    silent.correlation.status,
    "silent"
  );

  assert.equal(
    silent.correlation.correlation,
    null
  );

  for (const [left, right] of [
    [signal, silence],
    [silence, signal],
  ]) {
    const partial = measure(left, right);

    assert.equal(
      partial.balance.status,
      "one-channel-silent"
    );

    assert.equal(partial.balance.balanceDb, null);

    assert.equal(
      partial.correlation.status,
      "one-channel-silent"
    );

    assert.equal(
      partial.correlation.correlation,
      null
    );
  }
});

test("mono and multichannel recordings do not receive stereo-only measurements", () => {
  const signal = sineSamples({
    amplitude: 0.5,
    frames: 1000,
  });

  for (const channels of [
    [signal],
    [signal, signal, signal],
  ]) {
    const fixture = makeAudioFixture(channels);

    const balance = measureStereoBalance(fixture);
    const correlation = measureStereoCorrelation(fixture);

    assert.equal(
      balance.channelCount,
      channels.length
    );

    assert.equal(
      balance.channelRms.length,
      channels.length
    );

    assert.equal(balance.status, "not-applicable");
    assert.equal(balance.balanceDb, null);

    assert.equal(
      correlation.status,
      "not-applicable"
    );

    assert.equal(correlation.correlation, null);
  }
});

test("full-file correlation can conceal opposing local relationships", () => {
  const left = Float32Array.from(
    { length: 12000 },
    (_, index) =>
      index % 2 === 0 ? 0.5 : -0.5
  );

  const right = Float32Array.from(
    left,
    (sample, index) =>
      index < 6000 ? sample : -sample
  );

  const full = measure(left, right);

  const first = measure(
    left.slice(0, 6000),
    right.slice(0, 6000)
  );

  const second = measure(
    left.slice(6000),
    right.slice(6000)
  );

  assertClose(full.balance.balanceDb, 0);
  assertClose(full.correlation.correlation, 0);

  assertClose(first.correlation.correlation, 1);
  assertClose(second.correlation.correlation, -1);
});
