import test from "node:test";
import assert from "node:assert/strict";

import {
  REVISION_PROGRESS_STATUSES,
  sanitizeProducerRevisionProgress,
  getProducerRevisionStatus,
  updateProducerRevisionProgress,
} from "../src/listening/producerRevisionProgress.js";

const timestamp = "2026-11-21T12:00:00.000Z";

function observation(id = "obs-001", seconds = 84) {
  return {
    id,
    timestampSeconds: seconds,
    category: "Vocals",
    severity: "Moderate",
    observation: "Vocals drop",
    suggestedAction: "Bring vocals up again",
    evidenceStatus: "producer-confirmed",
    createdAt: timestamp,
  };
}

const observations = [observation()];

test("revision progress has four supported states", () => {
  assert.deepEqual(REVISION_PROGRESS_STATUSES, [
    "pending",
    "in-progress",
    "needs-review",
    "verified",
  ]);
});

test("new confirmed observations default to pending", () => {
  assert.equal(
    getProducerRevisionStatus([], observations, "obs-001"),
    "pending"
  );
});

test("unknown observations cannot acquire progress", () => {
  assert.equal(
    getProducerRevisionStatus([], observations, "unknown"),
    null
  );

  assert.throws(() => updateProducerRevisionProgress(
    [], observations, "unknown", "in-progress"
  ));
});

test("a producer can start working on a revision", () => {
  const result = updateProducerRevisionProgress(
    [], observations, "obs-001", "in-progress",
    { updatedAt: timestamp }
  );

  assert.equal(result[0].status, "in-progress");
  assert.equal(result[0].verifiedAt, null);
});

test("verification requires explicit producer confirmation", () => {
  assert.throws(
    () => updateProducerRevisionProgress(
      [], observations, "obs-001", "verified",
      { updatedAt: timestamp }
    ),
    /Explicit producer verification/
  );
});

test("explicit verification records its timestamp", () => {
  const result = updateProducerRevisionProgress(
    [], observations, "obs-001", "verified",
    { verifiedByProducer: true, updatedAt: timestamp }
  );

  assert.equal(result[0].status, "verified");
  assert.equal(result[0].verifiedAt, timestamp);
});

test("reopening a revision clears earlier verification", () => {
  const verified = updateProducerRevisionProgress(
    [], observations, "obs-001", "verified",
    { verifiedByProducer: true, updatedAt: timestamp }
  );

  const reopened = updateProducerRevisionProgress(
    verified, observations, "obs-001", "needs-review",
    { updatedAt: "2026-11-21T13:00:00.000Z" }
  );

  assert.equal(reopened[0].status, "needs-review");
  assert.equal(reopened[0].verifiedAt, null);
});

test("saved progress excludes unknown and invalid records", () => {
  const restored = sanitizeProducerRevisionProgress([
    {
      observationId: "obs-001",
      status: "in-progress",
      updatedAt: timestamp,
      verifiedAt: null,
    },
    {
      observationId: "unknown",
      status: "verified",
      updatedAt: timestamp,
      verifiedAt: timestamp,
    },
    {
      observationId: "obs-001",
      status: "verified",
      updatedAt: timestamp,
      verifiedAt: timestamp,
    },
  ], observations);

  assert.equal(restored.length, 1);
  assert.equal(restored[0].status, "in-progress");
});

test("progress remains isolated to valid project observations", () => {
  const original = updateProducerRevisionProgress(
    [], observations, "obs-001", "in-progress",
    { updatedAt: timestamp }
  );

  const otherProject = [
    observation("different-project", 45),
  ];

  assert.deepEqual(
    sanitizeProducerRevisionProgress(original, otherProject),
    []
  );
});

test("progress updates do not mutate original observations", () => {
  const entry = Object.freeze(observation());
  const source = Object.freeze([entry]);

  const result = updateProducerRevisionProgress(
    [], source, "obs-001", "needs-review",
    { updatedAt: timestamp }
  );

  assert.equal(result[0].status, "needs-review");
  assert.equal(entry.suggestedAction, "Bring vocals up again");
});

test("invalid statuses and timestamps are rejected", () => {
  assert.throws(() => updateProducerRevisionProgress(
    [], observations, "obs-001", "auto-completed"
  ));

  assert.throws(() => updateProducerRevisionProgress(
    [], observations, "obs-001", "pending",
    { updatedAt: "not-a-date" }
  ));
});

test("multiple revisions retain chronological order", () => {
  const entries = [
    observation("later", 84),
    observation("earlier", 12),
  ];

  let progress = updateProducerRevisionProgress(
    [], entries, "later", "in-progress",
    { updatedAt: timestamp }
  );

  progress = updateProducerRevisionProgress(
    progress, entries, "earlier", "pending",
    { updatedAt: timestamp }
  );

  assert.deepEqual(
    progress.map((entry) => entry.observationId),
    ["earlier", "later"]
  );
});