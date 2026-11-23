import test from "node:test";
import assert from "node:assert/strict";

import {
  buildSavedProjectRecord,
  buildSavedProjectsBackup,
  parseSavedProjectsBackup,
} from "../src/session/sessionStorage.js";

import { defaultProjectSession } from "../src/core/projectDefaults.js";

import {
  createProducerObservation,
} from "../src/listening/producerObservations.js";

import {
  createProducerBeforeAfterVerification,
  sanitizeProducerBeforeAfterVerifications,
} from "../src/listening/producerBeforeAfterVerification.js";

const timestamp = "2026-11-23T12:00:00.000Z";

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
    id: "obs-v68-storage-vocals",
    createdAt: timestamp,
  }
);

const comparison = createProducerBeforeAfterVerification(
  {
    observationId: observation.id,
    originalAudio: {
      name: "Original.mp3",
      size: 102400,
    },
    revisedAudio: {
      name: "Revised.wav",
      size: 204800,
    },
    beforeNote: "The vocals drop around 01:24.",
    afterNote: "The vocals are more consistent.",
    outcome: "partially-improved",
    confirmedByProducer: true,
  },
  [observation],
  { confirmedAt: timestamp }
);

function makeSnapshot(verifications) {
  return buildSavedProjectRecord(
    defaultProjectSession,
    "compare",
    "marcel",
    [observation],
    [],
    verifications
  );
}

test("local snapshot preserves producer comparison", () => {
  const record = makeSnapshot([comparison]);

  assert.equal(record.producerBeforeAfterVerifications.length, 1);

  const restored = record.producerBeforeAfterVerifications[0];

  assert.equal(restored.observationId, observation.id);
  assert.equal(restored.outcome, "partially-improved");
  assert.equal(restored.beforeNote, comparison.beforeNote);
  assert.equal(restored.afterNote, comparison.afterNote);
  assert.equal(restored.audience, "producer");
});

test("unrelated project comparisons are excluded", () => {
  const foreign = {
    ...comparison,
    observationId: "other-project-observation",
  };

  const record = makeSnapshot([foreign]);

  assert.deepEqual(record.producerBeforeAfterVerifications, []);
});

test("legacy saved projects remain compatible", () => {
  const record = buildSavedProjectRecord(
    defaultProjectSession,
    "draft",
    "marcel",
    [observation],
    []
  );

  assert.equal(
    Object.hasOwn(record, "producerBeforeAfterVerifications"),
    false
  );
});

test("comparison survives local backup round-trip", () => {
  const snapshot = makeSnapshot([comparison]);

  const backup = buildSavedProjectsBackup([snapshot]);
  const restored = parseSavedProjectsBackup(backup);

  assert.equal(restored.length, 1);

  const safe = sanitizeProducerBeforeAfterVerifications(
    restored[0].producerBeforeAfterVerifications,
    restored[0].producerObservations
  );

  assert.equal(safe.length, 1);
  assert.equal(safe[0].outcome, "partially-improved");
  assert.equal(safe[0].revisedAudio.name, "Revised.wav");

  assert.equal(
    Object.hasOwn(safe[0], "status"),
    false
  );
});