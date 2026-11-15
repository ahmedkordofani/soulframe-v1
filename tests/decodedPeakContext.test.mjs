import test from "node:test";
import assert from "node:assert/strict";
import {
  getAudioHealthRecommendation,
  getClippingRisk,
} from "../src/analysis/audioAnalysis.js";

const base = {
  status: "Ready",
  peak: 1.24,
  clippingRisk: "High",
  sampleRate: 48000,
  sourcePcm16Peak: {
    peak: 0.988,
    sampleRate: 44100,
  },
};

test("resampled overshoot receives an evidence-aware explanation", () => {
  const result = getAudioHealthRecommendation(base);

  assert.match(result, /Browser-resampled decoded audio/);
  assert.match(result, /original PCM16 sample peak/);
  assert.match(result, /does not prove clipping/);
  assert.match(result, /true peak before delivery/);
});

test("existing high-risk classification remains unchanged", () => {
  assert.equal(getClippingRisk(1.24), "High");
  assert.equal(getClippingRisk(0.98), "Medium");
  assert.equal(getClippingRisk(0.9), "Low");
});

test("matching sample rates retain the existing recommendation", () => {
  const result = getAudioHealthRecommendation({
    ...base,
    sampleRate: 44100,
  });

  assert.match(result, /very close to clipping/);
});

test("missing source peak retains existing behaviour", () => {
  const result = getAudioHealthRecommendation({
    ...base,
    sourcePcm16Peak: null,
  });

  assert.match(result, /very close to clipping/);
});

test("medium clipping risk retains existing advice", () => {
  const result = getAudioHealthRecommendation({
    ...base,
    peak: 0.98,
    clippingRisk: "Medium",
  });

  assert.match(result, /limited headroom/);
});

test("decoded peaks below full scale do not claim resampling overshoot", () => {
  const result = getAudioHealthRecommendation({
    ...base,
    peak: 0.9995,
  });

  assert.doesNotMatch(result, /Browser-resampled decoded audio/);
  assert.match(result, /very close to clipping/);
});