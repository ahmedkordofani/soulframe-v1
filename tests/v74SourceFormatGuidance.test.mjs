import test from "node:test";
import assert from "node:assert/strict";

import {
  getTechnicalFormatNotes,
  getTechnicalReadinessScore,
  getHumanizationPriorityScore,
  getHumanizationPriorityLabel,
  getHumanizationPriorityNote,
} from "../src/analysis/audioAnalysis.js";

const ready = {
  status: "Ready",
  sampleRate: 44100,
  channels: 2,
  clippingRisk: "Low",
  dynamics: "Moderate",
  brightness: "Dark / Warm",
  textureStability: "Stable",
};

function notes(analysis) {
  return getTechnicalFormatNotes(analysis).join("\n");
}

test("low source WAV sample rate is not hidden by standardized decoding", () => {
  const result = notes({
    ...ready,
    sourceWav: { sampleRate: 22050 },
  });

  assert.match(
    result,
    /original WAV sample rate is below 44\.1 kHz/
  );

  assert.match(
    result,
    /Upsampling alone does not restore missing audio detail/
  );

  assert.doesNotMatch(
    result,
    /Sample rate is suitable/
  );
});

test("verified source rates retain their original format guidance", () => {
  for (const sampleRate of [44100, 48000, 96000]) {
    const result = notes({
      ...ready,
      sourceWav: { sampleRate },
    });

    assert.match(
      result,
      /original WAV sample rate is at least 44\.1 kHz/
    );

    assert.match(
      result,
      /Confirm compatibility/
    );
  }
});

test("unknown source rate cannot establish delivery suitability", () => {
  for (const sourceWav of [
    undefined,
    null,
    {},
    { sampleRate: 0 },
    { sampleRate: -1 },
    { sampleRate: NaN },
    { sampleRate: Infinity },
    { sampleRate: "44100" },
  ]) {
    const result = notes({
      ...ready,
      sourceWav,
    });

    assert.match(
      result,
      /original source sample rate has not been verified/
    );

    assert.match(
      result,
      /does not establish the original file format or delivery suitability/
    );

    assert.doesNotMatch(
      result,
      /Sample rate is suitable/
    );
  }
});

test("source-format advice does not depend on decoded sample rate", () => {
  const sourceWav = { sampleRate: 48000 };

  const first = notes({
    ...ready,
    sampleRate: 44100,
    sourceWav,
  });

  const second = notes({
    ...ready,
    sampleRate: 48000,
    sourceWav,
  });

  assert.equal(first, second);
});

test("decoded channel descriptions remain explicitly qualified", () => {
  assert.match(
    notes({ ...ready, channels: 1 }),
    /decoded audio contains one channel/
  );

  for (const channels of [2, 6]) {
    assert.match(
      notes({ ...ready, channels }),
      /decoded audio contains two or more channels/
    );
  }
});

test("headroom guidance remains available", () => {
  for (const clippingRisk of ["Medium", "High"]) {
    assert.match(
      notes({ ...ready, clippingRisk }),
      /Headroom should be checked/
    );
  }
});

test("incomplete technical analysis produces no format guidance", () => {
  assert.deepEqual(getTechnicalFormatNotes(null), []);

  for (const status of ["Waiting", "Unavailable"]) {
    assert.deepEqual(
      getTechnicalFormatNotes({ ...ready, status }),
      []
    );
  }
});

test("high priority calls for listening rather than presumed revisions", () => {
  const analysis = {
    ...ready,
    clippingRisk: "High",
    dynamics: "Compressed",
    brightness: "Bright / Harsh",
    textureStability: "Unstable / Busy",
  };

  assert.equal(
    getHumanizationPriorityLabel(
      getHumanizationPriorityScore(analysis)
    ),
    "High Priority"
  );

  const result = getHumanizationPriorityNote(analysis);

  assert.match(
    result,
    /focused listening and technical review/
  );

  assert.match(
    result,
    /Confirm any audible concerns before deciding/
  );

  assert.doesNotMatch(
    result,
    /should receive a focused humanization pass/
  );
});

test("lower priority does not establish delivery approval", () => {
  assert.equal(
    getHumanizationPriorityLabel(
      getHumanizationPriorityScore(ready)
    ),
    "Low Priority"
  );

  assert.match(
    getHumanizationPriorityNote(ready),
    /Producer listening and final technical checks remain necessary/
  );
});

test("wording changes preserve existing readiness scoring", () => {
  assert.equal(
    getTechnicalReadinessScore(ready),
    95
  );

  assert.equal(
    getTechnicalReadinessScore({
      ...ready,
      clippingRisk: "Medium",
      dynamics: "Wide",
    }),
    78
  );

  assert.equal(
    getTechnicalReadinessScore({
      ...ready,
      clippingRisk: "High",
      dynamics: "Wide",
    }),
    63
  );
});
