import test from "node:test";
import assert from "node:assert/strict";

import {
  getTechnicalReadinessScore,
  getHumanizationPriorityScore,
  getHumanizationPriorityLabel,
  getTechnicalFormatNotes,
} from "../src/analysis/audioAnalysis.js";

const original = {
  status: "Ready",
  sampleRate: 44100,
  channels: 2,
  clippingRisk: "Low",
  dynamics: "Moderate",
  brightness: "Dark / Warm",
  textureStability: "Unstable / Busy",
};

const revised = {
  ...original,
  clippingRisk: "Medium",
  dynamics: "Wide",
};

test("technical readiness is independent of decoder sample rate", () => {
  for (const sampleRate of [
    undefined,
    null,
    0,
    22050,
    32000,
    44100,
    48000,
    88200,
    96000,
    192000,
  ]) {
    assert.equal(
      getTechnicalReadinessScore({
        ...original,
        sampleRate,
      }),
      95
    );

    assert.equal(
      getTechnicalReadinessScore({
        ...revised,
        sampleRate,
      }),
      78
    );
  }
});

test("humanization priority is independent of decoder rate alone", () => {
  for (const sampleRate of [
    undefined,
    22050,
    44100,
    48000,
    96000,
  ]) {
    assert.equal(
      getHumanizationPriorityScore({
        ...original,
        sampleRate,
      }),
      39
    );

    assert.equal(
      getHumanizationPriorityScore({
        ...revised,
        sampleRate,
      }),
      57
    );
  }
});

test("standardized analysis retains existing scoring calibration", () => {
  const highRisk = {
    ...revised,
    clippingRisk: "High",
  };

  assert.equal(
    getTechnicalReadinessScore(original),
    95
  );

  assert.equal(
    getTechnicalReadinessScore(revised),
    78
  );

  assert.equal(
    getTechnicalReadinessScore(highRisk),
    63
  );

  assert.equal(
    getHumanizationPriorityScore(highRisk),
    77
  );

  assert.equal(
    getHumanizationPriorityLabel(
      getHumanizationPriorityScore(highRisk)
    ),
    "High Priority"
  );
});

test("source format guidance remains independent of heuristic scoring", () => {
  const lowRate = {
    ...revised,
    sourceWav: { sampleRate: 22050 },
  };

  const highRate = {
    ...revised,
    sourceWav: { sampleRate: 96000 },
  };

  const unknownRate = {
    ...revised,
    sourceWav: null,
  };

  for (const analysis of [
    lowRate,
    highRate,
    unknownRate,
  ]) {
    assert.equal(
      getTechnicalReadinessScore(analysis),
      78
    );
  }

  assert.match(
    getTechnicalFormatNotes(lowRate).join("\n"),
    /original WAV sample rate is below 44\.1 kHz/
  );

  assert.match(
    getTechnicalFormatNotes(highRate).join("\n"),
    /original WAV sample rate is at least 44\.1 kHz/
  );

  assert.match(
    getTechnicalFormatNotes(unknownRate).join("\n"),
    /original source sample rate has not been verified/
  );
});

test("incomplete analysis cannot receive readiness scores", () => {
  assert.equal(
    getTechnicalReadinessScore(null),
    null
  );

  for (const status of [
    "Waiting",
    "Analyzing audio...",
    "Unavailable",
  ]) {
    const analysis = {
      ...original,
      status,
    };

    assert.equal(
      getTechnicalReadinessScore(analysis),
      null
    );

    assert.equal(
      getHumanizationPriorityScore(analysis),
      0
    );
  }
});
