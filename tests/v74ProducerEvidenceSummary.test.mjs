import test from "node:test";
import assert from "node:assert/strict";
import { buildProducerEvidenceSummary as summarize } from "../src/listening/producerEvidenceSummary.js";

const date = "2026-11-23T12:00:00.000Z";
const original = { name: "draft.mp3", size: 100, sha256: "a".repeat(64) };
const revised = { name: "edit.wav", size: 200, sha256: "b".repeat(64) };

const observation = (id = "obs-1") => ({
  id,
  timestampSeconds: 84,
  category: "Vocals",
  severity: "Moderate",
  observation: "PRIVATE_OBSERVATION",
  suggestedAction: "PRIVATE_ACTION",
  evidenceStatus: "producer-confirmed",
  createdAt: date,
});

const comparison = (outcome = "partially-improved", observationId = "obs-1") => ({
  observationId,
  originalAudio: original,
  revisedAudio: revised,
  beforeNote: "PRIVATE_BEFORE",
  afterNote: "PRIVATE_AFTER",
  outcome,
  confirmedAt: date,
  evidenceStatus: "producer-confirmed",
  audience: "producer",
});

const loaded = {
  reviewMode: "compare",
  originalMetadata: { ...original, sha256Status: "ready" },
  revisedMetadata: { ...revised, sha256Status: "ready" },
  originalUrl: "blob:original",
  revisedUrl: "blob:revised",
};

const fixture = () => ({
  ...loaded,
  observations: [observation()],
  verifications: [comparison()],
});

test("empty evidence does not imply completed producer work", () => {
  const result = summarize();
  assert.equal(result.observationCount, 0);
  assert.equal(result.comparisons.current, 0);
  assert.equal(result.producerApprovalRequired, true);
});

test("only valid unique observations and dependent evidence count", () => {
  const result = summarize({
    observations: [
      observation(), observation(),
      { ...observation("bad"), evidenceStatus: "automated" },
    ],
    progress: [{ observationId: "bad", status: "verified", updatedAt: date, verifiedAt: date }],
    verifications: [comparison("improved", "bad")],
  });
  assert.equal(result.observationCount, 1);
  assert.equal(result.recordedProgress.pending, 1);
  assert.equal(result.comparisons.recorded, 0);
  assert.equal(result.comparisons.missing, 1);
});

test("recorded progress is independent of recording identity and comparison outcome", () => {
  const result = summarize({
    observations: ["a", "b", "c", "d"].map(observation),
    progress: [
      { observationId: "b", status: "in-progress", updatedAt: date, verifiedAt: null },
      { observationId: "c", status: "needs-review", updatedAt: date, verifiedAt: null },
      { observationId: "d", status: "verified", updatedAt: date, verifiedAt: date },
    ],
  });
  assert.deepEqual(result.recordedProgress, {
    pending: 1, "in-progress": 1, "needs-review": 1, verified: 1,
  });
  assert.equal(result.recordedOpenTaskCount, 3);
  assert.equal(result.comparisons.current, 0);
  assert.equal(result.producerApprovalRequired, true);
});

test("both matching fingerprints reconnect a partial listening conclusion", () => {
  const result = summarize(fixture());
  assert.equal(result.comparisons.recorded, 1);
  assert.equal(result.comparisons.current, 1);
  assert.equal(result.comparisons.notCurrent, 0);
  assert.equal(result.comparisons.currentOutcomes["partially-improved"], 1);
  assert.equal(result.comparisons.currentReviewCount, 1);
  assert.equal(result.recordedProgress.pending, 1);
});

test("missing, pending or different recordings never count as current", () => {
  for (const override of [
    { originalUrl: "" },
    { revisedUrl: "" },
    { originalMetadata: null },
    { revisedMetadata: { ...revised, sha256Status: "pending" } },
    { originalMetadata: { ...original, sha256Status: "unavailable" } },
    { revisedMetadata: { ...loaded.revisedMetadata, sha256: "c".repeat(64) } },
    { originalMetadata: { ...loaded.originalMetadata, name: "renamed.mp3" } },
    { reviewMode: "draft" },
  ]) {
    const result = summarize({ ...fixture(), ...override });
    assert.equal(result.comparisons.recorded, 1);
    assert.equal(result.comparisons.current, 0);
    assert.equal(result.comparisons.notCurrent, 1);
    assert.equal(result.comparisons.currentOutcomes["partially-improved"], 0);
  }
});

test("legacy filename and size matches remain historical evidence", () => {
  const result = summarize({
    ...fixture(),
    verifications: [{
      ...comparison(),
      originalAudio: { name: original.name, size: original.size },
    }],
  });
  assert.equal(result.comparisons.recorded, 1);
  assert.equal(result.comparisons.current, 0);
  assert.equal(result.comparisons.notCurrent, 1);
});

test("all five listening outcomes remain distinct and cannot verify a task", () => {
  for (const outcome of ["improved", "partially-improved", "unchanged", "worsened", "inconclusive"]) {
    const result = summarize({
      ...fixture(),
      verifications: [comparison(outcome)],
    });
    assert.equal(result.comparisons.currentOutcomes[outcome], 1);
    assert.equal(result.comparisons.currentReviewCount, outcome === "improved" ? 0 : 1);
    assert.equal(result.recordedProgress.verified, 0);
    assert.equal(result.producerApprovalRequired, true);
  }
});

test("summary returns only derived counts and does not mutate private evidence", () => {
  const input = fixture();
  const before = JSON.stringify(input);
  const result = summarize(input);
  assert.equal(JSON.stringify(input), before);
  assert.equal(result.audience, "producer");
  assert.doesNotMatch(JSON.stringify(result), /PRIVATE_|obs-1|draft\.mp3|edit\.wav|blob:|sha256|a{64}|b{64}/);
});

test("mixed comparison records are classified independently", () => {
  const result = summarize({
    ...fixture(),
    observations: [observation(), observation("obs-2"), observation("obs-3")],
    verifications: [
      comparison(),
      { ...comparison("improved", "obs-2"), revisedAudio: { ...revised, sha256: "d".repeat(64) } },
    ],
  });
  assert.equal(result.comparisons.recorded, 2);
  assert.equal(result.comparisons.current, 1);
  assert.equal(result.comparisons.notCurrent, 1);
  assert.equal(result.comparisons.missing, 1);
  assert.equal(result.comparisons.currentOutcomes.improved, 0);
});
