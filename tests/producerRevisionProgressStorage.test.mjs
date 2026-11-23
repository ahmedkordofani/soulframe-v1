import test from "node:test";
import assert from "node:assert/strict";

import {
  buildSavedProjectRecord,
  buildSavedProjectsBackup,
  parseSavedProjectsBackup,
} from "../src/session/sessionStorage.js";

import { defaultProjectSession } from "../src/core/projectDefaults.js";
import { createProducerObservation } from "../src/listening/producerObservations.js";

import {
  updateProducerRevisionProgress,
  sanitizeProducerRevisionProgress,
} from "../src/listening/producerRevisionProgress.js";

const timestamp = "2026-11-21T12:00:00.000Z";

const observation = createProducerObservation(
  {
    timestamp: "01:24",
    category: "Vocals",
    severity: "Moderate",
    observation: "Vocals drop",
    suggestedAction: "Bring vocals up again",
    confirmedByProducer: true,
  },
  {
    id: "obs-v67-vocals",
    createdAt: timestamp,
  }
);

function saveWithProgress(progress) {
  return buildSavedProjectRecord(
    defaultProjectSession,
    "draft",
    "marcel",
    [observation],
    progress
  );
}

test("saved project preserves valid revision progress", () => {
  const progress = updateProducerRevisionProgress(
    [],
    [observation],
    observation.id,
    "in-progress",
    { updatedAt: timestamp }
  );

  const record = saveWithProgress(progress);

  assert.equal(record.producerObservations.length, 1);
  assert.equal(record.producerRevisionProgress.length, 1);
  assert.equal(
    record.producerRevisionProgress[0].status,
    "in-progress"
  );
  assert.equal(
    record.producerRevisionProgress[0].observationId,
    observation.id
  );
});

test("unknown observation progress is excluded from snapshots", () => {
  const record = saveWithProgress([
    {
      observationId: "unknown-project-observation",
      status: "verified",
      updatedAt: timestamp,
      verifiedAt: timestamp,
    },
  ]);

  assert.deepEqual(record.producerRevisionProgress, []);
});

test("legacy saved-project records remain compatible", () => {
  const record = buildSavedProjectRecord(
    defaultProjectSession,
    "draft",
    "marcel"
  );

  assert.equal(
    Object.hasOwn(record, "producerRevisionProgress"),
    false
  );

  assert.equal(
    Object.hasOwn(record, "producerObservations"),
    false
  );
});

test("saved progress survives the existing backup format", () => {
  const progress = updateProducerRevisionProgress(
    [],
    [observation],
    observation.id,
    "needs-review",
    { updatedAt: timestamp }
  );

  const record = saveWithProgress(progress);

  const backup = buildSavedProjectsBackup([record]);
  const restored = parseSavedProjectsBackup(backup);

  assert.equal(restored.length, 1);
  assert.equal(
    restored[0].producerRevisionProgress[0].status,
    "needs-review"
  );

  assert.deepEqual(
    sanitizeProducerRevisionProgress(
      restored[0].producerRevisionProgress,
      restored[0].producerObservations
    ),
    progress
  );
});