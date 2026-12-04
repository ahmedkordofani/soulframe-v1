import test from "node:test";
import assert from "node:assert/strict";
import { buildProducerWorkflowGuidance as guide } from "../src/listening/producerWorkflowGuidance.js";

const date = "2026-11-23T12:00:00.000Z";
const ready = { status: "Ready" };
const original = { name: "PRIVATE_ORIGINAL.mp3", size: 100, sha256: "a".repeat(64) };
const revised = { name: "PRIVATE_REVISED.wav", size: 200, sha256: "b".repeat(64) };

const observation = (id = "private-id") => ({
  id, timestampSeconds: 84, category: "Vocals", severity: "Moderate",
  observation: "PRIVATE_OBSERVATION", suggestedAction: "PRIVATE_ACTION",
  evidenceStatus: "producer-confirmed", createdAt: date,
});

const comparison = (outcome = "partially-improved") => ({
  observationId: "private-id",
  originalAudio: original,
  revisedAudio: revised,
  beforeNote: "PRIVATE_BEFORE",
  afterNote: "PRIVATE_AFTER",
  outcome,
  confirmedAt: date,
  evidenceStatus: "producer-confirmed",
  audience: "producer",
});

const fixture = () => ({
  reviewMode: "compare",
  observations: [observation()],
  verifications: [comparison()],
  draftAudioAnalysis: ready,
  humanizedAudioAnalysis: ready,
  originalMetadata: { ...original, sha256Status: "ready" },
  revisedMetadata: { ...revised, sha256Status: "ready" },
  originalUrl: "blob:original",
  revisedUrl: "blob:revised",
});

const ids = (result) => result.recommendations.map((item) => item.id);

test("empty and partial evidence identify missing technical analysis", () => {
  assert.deepEqual(ids(guide()), [
    "analyze-original",
    "confirm-observations",
    "producer-approval",
  ]);

  for (const [draft, revised, missing] of [
    [ready, null, "analyze-revised"],
    [null, ready, "analyze-original"],
  ]) {
    const result = guide({
      reviewMode: "compare",
      draftAudioAnalysis: draft,
      humanizedAudioAnalysis: revised,
    });

    assert.equal(result.analysisState, "partial");
    assert.equal(ids(result)[0], missing);
    assert.equal(result.producerApprovalRequired, true);
  }
});

test("draft guidance ignores retained comparison conclusions", () => {
  const result = guide({ ...fixture(), reviewMode: "draft" });

  assert.equal(result.analysisState, "complete");
  assert.deepEqual(ids(result), [
    "review-open-tasks",
    "producer-approval",
  ]);

  assert.equal(result.summary.comparisons.current, 0);
});

test("matched partial improvement remains a listening review task", () => {
  const result = guide(fixture());

  assert.equal(result.summary.comparisons.current, 1);

  assert.deepEqual(ids(result), [
    "review-outcomes",
    "review-open-tasks",
    "producer-approval",
  ]);

  assert.equal(result.summary.recordedProgress.verified, 0);
});

test("unmatched and metadata-only comparisons remain historical", () => {
  for (const overrides of [
    { originalUrl: "" },
    { revisedMetadata: { ...revised, sha256Status: "pending" } },
    {
      revisedMetadata: {
        ...revised,
        sha256Status: "ready",
        sha256: "c".repeat(64),
      },
    },
    {
      verifications: [{
        ...comparison(),
        originalAudio: {
          name: original.name,
          size: original.size,
        },
      }],
    },
  ]) {
    const result = guide({ ...fixture(), ...overrides });

    assert.equal(result.summary.comparisons.notCurrent, 1);
    assert.ok(ids(result).includes("reconnect-comparisons"));
    assert.ok(!ids(result).includes("review-outcomes"));
    assert.ok(!ids(result).includes("record-comparisons"));
  }
});

test("missing comparisons remain distinct from saved historical comparisons", () => {
  const result = guide({
    ...fixture(),
    originalUrl: "",
    observations: [observation(), observation("second")],
  });

  assert.equal(result.summary.comparisons.notCurrent, 1);
  assert.equal(result.summary.comparisons.missing, 1);
  assert.ok(ids(result).includes("reconnect-comparisons"));
  assert.ok(ids(result).includes("record-comparisons"));
});

test("saved verified progress cannot suppress non-improved listening outcomes", () => {
  const progress = [{
    observationId: "private-id",
    status: "verified",
    updatedAt: date,
    verifiedAt: date,
  }];

  const result = guide({ ...fixture(), progress });

  assert.equal(result.summary.recordedOpenTaskCount, 0);

  assert.deepEqual(ids(result), [
    "review-outcomes",
    "recheck-verified-tasks",
    "producer-approval",
  ]);

  const improved = guide({
    ...fixture(),
    progress,
    verifications: [comparison("improved")],
  });

  assert.deepEqual(ids(improved), [
    "recheck-verified-tasks",
    "producer-approval",
  ]);

  assert.equal(improved.producerApprovalRequired, true);
});

test("audio-free explicit demos do not activate production guidance", () => {
  const result = guide({
    projectSession: { projectOrigin: "demo" },
    observations: [observation()],
  });

  assert.equal(result.applicable, false);
  assert.equal(result.summary, null);
  assert.deepEqual(ids(result), []);

  assert.equal(
    guide({
      ...fixture(),
      projectSession: { projectOrigin: "demo" },
    }).applicable,
    true
  );

  assert.equal(guide({ projectSession: {} }).applicable, true);
});

test("private guidance returns no raw evidence and never mutates inputs", () => {
  const input = {
    ...fixture(),
    projectSession: { producerNotes: "PRIVATE_NOTES" },
  };

  const before = JSON.stringify(input);
  const result = guide(input);

  assert.equal(JSON.stringify(input), before);
  assert.equal(result.audience, "producer");

  assert.doesNotMatch(
    JSON.stringify(result),
    /PRIVATE_|private-id|blob:|sha256|a{64}|b{64}/
  );

  assert.equal(
    new Set(ids(result)).size,
    ids(result).length
  );
});
