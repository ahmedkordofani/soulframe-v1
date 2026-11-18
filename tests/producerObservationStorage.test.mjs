import test from "node:test";
import assert from "node:assert/strict";

import {
  sanitizeStoredProducerObservations,
} from "../src/listening/producerObservations.js";

import {
  buildSavedProjectRecord,
  buildSavedProjectsBackup,
  parseSavedProjectsBackup,
} from "../src/session/sessionStorage.js";

import {
  defaultProjectSession,
} from "../src/core/projectDefaults.js";

const confirmed = {
  id: "obs-001",
  timestampSeconds: 84,
  category: "Vocals",
  severity: "Moderate",
  observation: "Vocal entrance feels early.",
  suggestedAction: "Adjust the vocal timing.",
  evidenceStatus: "producer-confirmed",
  createdAt: "2026-11-16T20:00:00.000Z",
};

test("valid observations survive local project snapshot round-trip", () => {
  const record = buildSavedProjectRecord(
    defaultProjectSession,
    "draft",
    "marcel",
    [confirmed]
  );

  assert.deepEqual(record.producerObservations, [confirmed]);

  const backup = buildSavedProjectsBackup([record]);
  const restored = parseSavedProjectsBackup(backup);

  assert.deepEqual(restored[0].producerObservations, [confirmed]);
});

test("legacy project records retain their original shape", () => {
  const record = buildSavedProjectRecord(
    defaultProjectSession,
    "draft",
    "marcel"
  );

  assert.equal(Object.hasOwn(record, "producerObservations"), false);
  assert.equal(record.reviewMode, "draft");
  assert.equal(record.selectedPreset, "marcel");
});

test("malformed and unverified observations are rejected", () => {
  const entries = [
    confirmed,
    { ...confirmed, id: "not-confirmed", evidenceStatus: "suggested" },
    { ...confirmed, id: "bad-time", timestampSeconds: -1 },
    { ...confirmed, id: "bad-category", category: "AI detected" },
    { ...confirmed, id: "empty-note", observation: "  " },
    { ...confirmed, id: "invalid-date", createdAt: "invalid" },
    { ...confirmed, observation: "Duplicate ID" },
  ];

  assert.deepEqual(
    sanitizeStoredProducerObservations(entries),
    [confirmed]
  );
});

test("invalid storage values produce an empty observation list", () => {
  for (const value of [null, undefined, {}, "invalid"]) {
    assert.deepEqual(sanitizeStoredProducerObservations(value), []);
  }
});

test("saved observations are limited to 100 entries", () => {
  const entries = Array.from({ length: 120 }, (_, index) => ({
    ...confirmed,
    id: `obs-${index}`,
  }));

  const stored = sanitizeStoredProducerObservations(entries);

  assert.equal(stored.length, 100);
  assert.equal(stored[0].id, "obs-0");
  assert.equal(stored[99].id, "obs-99");
});

test("unexpected record properties are not copied to storage", () => {
  const stored = sanitizeStoredProducerObservations([
    { ...confirmed, unverifiedAiClaim: "Definitely AI generated" },
  ]);

  assert.equal(stored.length, 1);
  assert.equal(Object.hasOwn(stored[0], "unverifiedAiClaim"), false);
});