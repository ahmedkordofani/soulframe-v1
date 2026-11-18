import test from "node:test";
import assert from "node:assert/strict";

import {
  parseObservationTimestamp,
  createProducerObservation,
  OBSERVATION_CATEGORIES,
  OBSERVATION_SEVERITIES,
} from "../src/listening/producerObservations.js";

const input = {
  timestamp: "01:24",
  category: "Vocals",
  severity: "Moderate",
  observation: "Vocal entrance feels early.",
  suggestedAction: "Adjust the entrance and listen again.",
  confirmedByProducer: true,
};

const metadata = {
  id: "observation-001",
  createdAt: "2026-11-16T20:00:00.000Z",
};

test("parses minute-second timestamps", () => {
  assert.equal(parseObservationTimestamp("01:24"), 84);
  assert.equal(parseObservationTimestamp("00:00"), 0);
});

test("supports longer recordings with hours", () => {
  assert.equal(parseObservationTimestamp("01:02:03"), 3723);
});

test("rejects invalid timestamps", () => {
  for (const value of [
    "", "hello", "-01:24", "01:60",
    "01:70:00", "1:2", null,
  ]) {
    assert.equal(parseObservationTimestamp(value), null);
  }
});

test("creates a structured producer-confirmed observation", () => {
  const record = createProducerObservation(input, metadata);

  assert.equal(record.id, metadata.id);
  assert.equal(record.timestampSeconds, 84);
  assert.equal(record.category, "Vocals");
  assert.equal(record.severity, "Moderate");
  assert.equal(record.evidenceStatus, "producer-confirmed");
  assert.equal(record.observation, input.observation);
  assert.equal(record.suggestedAction, input.suggestedAction);
});

test("rejects observations without explicit confirmation", () => {
  assert.throws(
    () => createProducerObservation({
      ...input,
      confirmedByProducer: false,
    }, metadata),
    /Explicit producer confirmation/
  );
});

test("rejects empty producer observations", () => {
  assert.throws(
    () => createProducerObservation({
      ...input,
      observation: "   ",
    }, metadata),
    /valid listening observation/
  );
});

test("rejects invalid categories and severities", () => {
  assert.throws(
    () => createProducerObservation({
      ...input,
      category: "AI detected",
    }, metadata),
    /Invalid listening category/
  );

  assert.throws(
    () => createProducerObservation({
      ...input,
      severity: "Critical",
    }, metadata),
    /Invalid observation severity/
  );
});

test("requires stable identity and valid creation metadata", () => {
  assert.throws(
    () => createProducerObservation(input, {
      ...metadata,
      id: "",
    }),
    /stable observation ID/
  );

  assert.throws(
    () => createProducerObservation(input, {
      ...metadata,
      createdAt: "not-a-date",
    }),
    /valid creation timestamp/
  );
});

test("preserves the supported review vocabulary", () => {
  assert.ok(OBSERVATION_CATEGORIES.includes("Timing"));
  assert.ok(OBSERVATION_CATEGORIES.includes("Arrangement"));
  assert.deepEqual(
    OBSERVATION_SEVERITIES,
    ["Low", "Moderate", "High"]
  );
});