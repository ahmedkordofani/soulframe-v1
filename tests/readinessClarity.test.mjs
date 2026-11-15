import test from "node:test";
import assert from "node:assert/strict";

import {
  getTechnicalFormatNotes,
  getTechnicalReadinessScore,
  getTechnicalReadinessLabel,
} from "../src/analysis/audioAnalysis.js";

const analysis = {
  status: "Ready",
  clippingRisk: "Low",
  dynamics: "Wide",
  sampleRate: 44100,
  channels: 2,
};

test("readiness notes identify the score as an automated estimate", () => {
  const notes = getTechnicalFormatNotes(analysis).join(" ");

  assert.match(notes, /automated screening estimate/);
  assert.match(notes, /browser-decoded measurements/);
  assert.match(notes, /true-peak assessment/);
  assert.match(notes, /Producer listening/);
});

test("high scores do not automatically approve client delivery", () => {
  const label = getTechnicalReadinessLabel(98);

  assert.equal(label, "Strong Technical Indicators");
  assert.doesNotMatch(label, /Client-Ready/);
});

test("low scores recommend review without assuming repair", () => {
  const label = getTechnicalReadinessLabel(40);

  assert.equal(label, "Priority Technical Review");
});

test("existing technical-readiness calculations stay unchanged", () => {
  assert.equal(getTechnicalReadinessScore(analysis), 98);

  const highRisk = {
    ...analysis,
    clippingRisk: "High",
  };

  assert.equal(getTechnicalReadinessScore(highRisk), 63);
});

test("unavailable audio still has no readiness score", () => {
  assert.equal(getTechnicalReadinessScore(null), null);
  assert.deepEqual(getTechnicalFormatNotes(null), []);
});