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
  measureStereoBalance,
} from "../src/analysis/stereoBalance.js";

import {
  getDecodedSignalStatus,
  getAudioHealthRecommendation,
  getTechnicalFormatNotes,
  buildArtifactClues,
  buildArtifactClueSentence,
  getTechnicalReadinessScore,
  getHumanizationPriorityScore,
} from "../src/analysis/audioAnalysis.js";

function analyze(channels) {
  const fixture = makeAudioFixture(channels);
  const measured = measureAudioBuffer(fixture);

  return {
    ...measured,
    status: getDecodedSignalStatus(measured.peak),
    sampleRate: fixture.sampleRate,
    channels: fixture.numberOfChannels,
    stereoBalance: measureStereoBalance(fixture),
    clippingRisk: "Low",
    dynamics: "Compressed",
    brightness: "Dark / Warm",
    textureStability: "Unstable / Busy",
  };
}

function outputs(analysis) {
  return [
    getAudioHealthRecommendation(analysis),
    getTechnicalFormatNotes(analysis).join(" "),
    JSON.stringify(buildArtifactClues(analysis)),
  ];
}

const tone = sineSamples({ amplitude: 0.25 });
const zeros = new Float32Array(tone.length);

test("right-channel silence receives explicit configuration guidance", () => {
  const analysis = analyze([tone, zeros]);

  assert.equal(analysis.status, "Ready");

  for (const output of outputs(analysis)) {
    assert.match(output, /Right channel is silent/i);
    assert.match(output, /channel configuration/i);
    assert.match(output, /may be intentional/i);
  }
});

test("left-channel silence receives direction-specific guidance", () => {
  const analysis = analyze([zeros, tone]);

  for (const output of outputs(analysis)) {
    assert.match(output, /Left channel is silent/i);
  }
});

test("very quiet non-zero audio receives an advisory warning", () => {
  const quiet = sineSamples({
    amplitude: 1 / 32768,
  });

  const analysis = analyze([quiet, quiet]);

  assert.equal(analysis.status, "Ready");
  assert.ok(analysis.peak > 0);

  for (const output of outputs(analysis)) {
    assert.match(output, /non-zero signal/i);
    assert.match(output, /-60 dBFS/i);
    assert.match(output, /audibility, gain staging/i);
    assert.match(output, /not a delivery standard/i);
  }
});

test("the advisory threshold has an explicit numerical boundary", () => {
  const baseline = analyze([tone, tone]);

  for (const peak of [0.001, 0.000999]) {
    const clues = buildArtifactClues({
      ...baseline,
      peak,
    });

    assert.ok(
      clues.some(
        (clue) => clue.title === "Very low signal level"
      )
    );
  }

  for (const peak of [
    0.001001, 0.25, undefined, NaN, Infinity,
  ]) {
    const clues = buildArtifactClues({
      ...baseline,
      peak,
    });

    assert.ok(
      !clues.some(
        (clue) => clue.title === "Very low signal level"
      )
    );
  }
});

test("complete digital silence retains its distinct protection", () => {
  const analysis = analyze([zeros, zeros]);

  assert.equal(analysis.status, "Silent recording");

  const clues = buildArtifactClues(analysis);

  assert.equal(clues.length, 1);
  assert.equal(clues[0].title, "Silent recording");

  assert.equal(getTechnicalReadinessScore(analysis), null);
});

test("normal stereo audio retains its established screening calibration", () => {
  const analysis = analyze([tone, tone]);

  assert.equal(getTechnicalReadinessScore(analysis), 78);

  assert.ok(
    getHumanizationPriorityScore(analysis) > 0
  );

  assert.doesNotMatch(
    JSON.stringify(outputs(analysis)),
    /Very low signal level|Silent stereo channel review/i
  );
});

test("simultaneous low level and silent channel warnings are retained", () => {
  const quiet = sineSamples({
    amplitude: 1 / 32768,
  });

  const analysis = analyze([quiet, zeros]);

  const recommendation =
    getAudioHealthRecommendation(analysis);

  assert.match(recommendation, /Right channel is silent/i);
  assert.match(recommendation, /non-zero signal/i);

  const sentence = buildArtifactClueSentence(analysis);

  assert.match(sentence, /Silent stereo channel review/i);
  assert.match(sentence, /Very low signal level/i);
});

test("existing high clipping guidance retains precedence", () => {
  const analysis = {
    ...analyze([tone, zeros]),
    peak: 1.25,
    clippingRisk: "High",
  };

  assert.match(
    getAudioHealthRecommendation(analysis),
    /clipping/i
  );

  assert.ok(
    getTechnicalFormatNotes(analysis).some(
      (note) => /Right channel is silent/i.test(note)
    )
  );
});
