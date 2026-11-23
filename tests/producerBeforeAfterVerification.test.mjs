import test from "node:test";
import assert from "node:assert/strict";

import {
  createProducerObservation,
} from "../src/listening/producerObservations.js";

import {
  REVISION_COMPARISON_OUTCOMES,
  createProducerBeforeAfterVerification,
  sanitizeProducerBeforeAfterVerifications,
  getProducerBeforeAfterVerification,
  upsertProducerBeforeAfterVerification,
} from "../src/listening/producerBeforeAfterVerification.js";

const confirmedAt = "2026-11-23T12:00:00.000Z";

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
    id: "obs-v68-vocals",
    createdAt: confirmedAt,
  }
);

const observations = [observation];

function input(overrides = {}) {
  return {
    observationId: observation.id,
    originalAudio: {
      name: "Original Draft.wav",
      size: 102400,
    },
    revisedAudio: {
      name: "Humanized Revision.wav",
      size: 103600,
    },
    beforeNote: "The vocal drops at 01:24.",
    afterNote: "The revised vocal is easier to hear.",
    outcome: "improved",
    confirmedByProducer: true,
    ...overrides,
  };
}

function create(overrides = {}) {
  return createProducerBeforeAfterVerification(
    input(overrides),
    observations,
    { confirmedAt }
  );
}

test("supports five human-selected comparison outcomes", () => {
  assert.deepEqual(REVISION_COMPARISON_OUTCOMES, [
    "improved",
    "partially-improved",
    "unchanged",
    "worsened",
    "inconclusive",
  ]);
});

test("records a producer-confirmed before/after comparison", () => {
  const record = create();

  assert.equal(record.observationId, observation.id);
  assert.equal(record.outcome, "improved");
  assert.equal(record.originalAudio.name, "Original Draft.wav");
  assert.equal(record.revisedAudio.size, 103600);
  assert.equal(record.confirmedAt, confirmedAt);
  assert.equal(record.evidenceStatus, "producer-confirmed");
  assert.equal(record.audience, "producer");
});

test("requires explicit producer confirmation", () => {
  assert.throws(
    () => create({ confirmedByProducer: false }),
    /Explicit producer listening confirmation/
  );
});

test("rejects comparisons for unknown observations", () => {
  assert.throws(
    () => create({ observationId: "other-project" }),
    /valid producer-confirmed observation/
  );
});

test("requires both recording references", () => {
  assert.throws(
    () => create({ originalAudio: null }),
    /Recording metadata/
  );

  assert.throws(
    () => create({ revisedAudio: null }),
    /Recording metadata/
  );
});

test("rejects invalid recording metadata", () => {
  assert.throws(
    () => create({
      revisedAudio: { name: "Revision.wav", size: -1 },
    }),
    /Invalid recording metadata/
  );
});

test("requires meaningful before and after notes", () => {
  assert.throws(
    () => create({ beforeNote: " " }),
    /producer listening note/
  );

  assert.throws(
    () => create({ afterNote: "" }),
    /producer listening note/
  );
});

test("does not invent an improvement outcome", () => {
  assert.throws(
    () => create({ outcome: undefined }),
    /Invalid comparison outcome/
  );
});

test("requires a valid confirmation timestamp", () => {
  assert.throws(
    () => createProducerBeforeAfterVerification(
      input(),
      observations,
      { confirmedAt: "invalid" }
    ),
    /confirmation timestamp/
  );
});

test("removes unknown properties from saved records", () => {
  const record = {
    ...create(),
    inventedQualityScore: 100,
    privateAudioBuffer: [1, 2, 3],
  };

  const restored = sanitizeProducerBeforeAfterVerifications(
    [record],
    observations
  );

  assert.equal(restored.length, 1);
  assert.equal(
    Object.hasOwn(restored[0], "inventedQualityScore"),
    false
  );
  assert.equal(
    Object.hasOwn(restored[0], "privateAudioBuffer"),
    false
  );
});

test("comparisons remain isolated to valid observations", () => {
  const record = create();

  assert.deepEqual(
    sanitizeProducerBeforeAfterVerifications(
      [record],
      []
    ),
    []
  );
});

test("updating a comparison replaces the previous conclusion", () => {
  const original = create();

  const updated = upsertProducerBeforeAfterVerification(
    [original],
    observations,
    input({
      outcome: "partially-improved",
      afterNote: "Some vocal drops remain.",
    }),
    { confirmedAt }
  );

  assert.equal(updated.length, 1);
  assert.equal(updated[0].outcome, "partially-improved");
  assert.equal(
    getProducerBeforeAfterVerification(
      updated,
      observations,
      observation.id
    ).afterNote,
    "Some vocal drops remain."
  );
});

test("comparison records do not change revision progress", () => {
  const record = create();

  assert.equal(
    Object.hasOwn(record, "verifiedAt"),
    false
  );
  assert.equal(
    Object.hasOwn(record, "status"),
    false
  );
});