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
  getClippingRisk,
  getDynamicsLabel,
  getBrightnessLabel,
  getTextureStabilityLabel,
  getAudioHealthRecommendation,
  buildArtifactClues,
  buildListeningFocusItems,
  getTechnicalReadinessScore,
  getHumanizationPriorityScore,
} from "../src/analysis/audioAnalysis.js";

function analyzeFixture(samples) {
  const measured = measureAudioBuffer(
    makeAudioFixture([samples])
  );

  return {
    ...measured,
    status: "Ready",
    sampleRate: 44100,
    channels: 1,
    clippingRisk: getClippingRisk(measured.peak),
    dynamics: getDynamicsLabel(measured.dynamicRange),
    brightness: getBrightnessLabel(measured.brightnessScore),
    textureStability: getTextureStabilityLabel(
      measured.textureMovement
    ),
  };
}

const stableAnalysis = {
  status: "Ready",
  channels: 2,
  clippingRisk: "Low",
  dynamics: "Moderate",
  brightness: "Balanced",
  textureStability: "Stable",
};

test("sustained pure tones produce qualified texture review guidance", () => {
  const analysis = analyzeFixture(
    sineSamples({
      frequency: 4410,
      amplitude: 0.5,
      phase: Math.PI / 7,
    })
  );

  assert.equal(analysis.textureMovement, 1);

  assert.equal(
    analysis.textureStability,
    "Unstable / Busy"
  );

  const clue = buildArtifactClues(analysis).find(
    (item) => item.title === "Texture proxy review"
  );

  assert.ok(clue);
  assert.match(clue.note, /sustained tone/i);
  assert.match(clue.note, /by listening/i);

  const recommendation =
    getAudioHealthRecommendation(analysis);

  assert.match(recommendation, /sustained tones/i);
  assert.match(recommendation, /by listening/i);
});

test("brightness guidance does not claim AI origin or established harshness", () => {
  const analysis = {
    ...stableAnalysis,
    brightness: "Bright / Potentially Harsh",
  };

  const clue = buildArtifactClues(analysis).find(
    (item) => item.title === "High-frequency detail review"
  );

  assert.ok(clue);
  assert.match(clue.note, /not a direct spectral/i);

  const recommendation =
    getAudioHealthRecommendation(analysis);

  assert.match(
    recommendation,
    /does not establish harshness or AI origin/i
  );
});

test("small block RMS spread does not establish emotional flatness", () => {
  const analysis = {
    ...stableAnalysis,
    dynamics: "Compressed",
  };

  const clue = buildArtifactClues(analysis).find(
    (item) => item.title === "Block-level contrast review"
  );

  assert.ok(clue);

  assert.match(
    clue.note,
    /does not establish compression or emotional flatness/i
  );

  assert.match(
    getAudioHealthRecommendation(analysis),
    /non-silent block RMS spread/i
  );
});

test("wide dynamics do not automatically establish musical improvement", () => {
  const analysis = {
    ...stableAnalysis,
    dynamics: "Wide",
  };

  const recommendation =
    getAudioHealthRecommendation(analysis);

  assert.match(
    recommendation,
    /non-silent block RMS spread/i
  );

  assert.match(
    recommendation,
    /intended musical presentation/i
  );

  assert.doesNotMatch(
    recommendation,
    /cleaning AI artifacts/i
  );
});

test("absence of proxy flags does not imply absence of musical problems", () => {
  const clues = buildArtifactClues(stableAnalysis);

  assert.equal(clues.length, 1);

  assert.equal(
    clues[0].title,
    "No flagged screening indicator"
  );

  assert.match(
    clues[0].note,
    /does not establish an absence of artifacts/i
  );

  assert.match(
    getAudioHealthRecommendation(stableAnalysis),
    /does not establish musical quality or delivery readiness/i
  );
});

test("headroom guidance remains a technical review prompt", () => {
  for (const risk of ["Medium", "High"]) {
    const analysis = {
      ...stableAnalysis,
      clippingRisk: risk,
    };

    const clue = buildArtifactClues(analysis).find(
      (item) => item.title === "Headroom may affect perception"
    );

    assert.ok(clue);
    assert.match(clue.note, /source integrity/i);
    assert.match(clue.note, /audible distortion/i);
    assert.match(clue.note, /export headroom/i);
  }
});

test("producer listening prompts preserve interpretation boundaries", () => {
  const analysis = {
    ...stableAnalysis,
    brightness: "Bright / Potentially Harsh",
    textureStability: "Unstable / Busy",
  };

  const focus = buildListeningFocusItems(analysis)
    .join(" ");

  assert.match(focus, /high-frequency detail/i);

  assert.match(
    focus,
    /does not establish AI origin or musical instability/i
  );
});

test("existing technical screening calibration is preserved", () => {
  const draft = {
    ...stableAnalysis,
    brightness: "Dark / Warm",
    textureStability: "Unstable / Busy",
  };

  const revised = {
    ...draft,
    clippingRisk: "Medium",
    dynamics: "Wide",
  };

  assert.equal(getTechnicalReadinessScore(draft), 95);
  assert.equal(getTechnicalReadinessScore(revised), 78);

  assert.equal(getHumanizationPriorityScore(draft), 39);
  assert.equal(getHumanizationPriorityScore(revised), 57);
});
