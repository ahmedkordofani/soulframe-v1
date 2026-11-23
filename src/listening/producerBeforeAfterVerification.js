/**
 * SoulFrame V6.8 - Human-confirmed before/after comparisons.
 *
 * Stores private producer listening conclusions.
 * Recording references contain metadata, not audio samples.
 * No automated metric establishes musical improvement.
 */

import {
  buildProducerRevisionTasks,
} from "./producerRevisionTasks.js";

export const REVISION_COMPARISON_OUTCOMES = Object.freeze([
  "improved",
  "partially-improved",
  "unchanged",
  "worsened",
  "inconclusive",
]);

function validTimestamp(value) {
  return (
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(value) &&
    Number.isFinite(Date.parse(value))
  );
}

export function cleanAudioReference(value) {
  if (!value || typeof value !== "object" ||
      Array.isArray(value)) {
    throw new TypeError("Recording metadata is required.");
  }

  const name = typeof value.name === "string"
    ? value.name.trim()
    : "";

  if (!name || name.length > 255 ||
      !Number.isSafeInteger(value.size) ||
      value.size <= 0) {
    throw new TypeError("Invalid recording metadata.");
  }

  const sha256 = value.sha256;

  if (
    sha256 !== undefined &&
    (typeof sha256 !== "string" ||
      !/^[a-f0-9]{64}$/.test(sha256))
  ) {
    throw new TypeError(
      "Invalid recording SHA-256 fingerprint."
    );
  }

  return sha256 === undefined
    ? { name, size: value.size }
    : { name, size: value.size, sha256 };
}

function cleanNote(value) {
  const note = typeof value === "string"
    ? value.trim()
    : "";

  if (!note || note.length > 2000) {
    throw new TypeError("A producer listening note is required.");
  }

  return note;
}

export function createProducerBeforeAfterVerification(
  input,
  observations,
  metadata = {}
) {
  if (!input || typeof input !== "object" ||
      Array.isArray(input)) {
    throw new TypeError("Comparison input must be an object.");
  }

  if (input.confirmedByProducer !== true) {
    throw new TypeError(
      "Explicit producer listening confirmation is required."
    );
  }

  const tasks = buildProducerRevisionTasks(observations);
  const validIds = new Set(tasks.map((task) => task.id));

  if (!validIds.has(input.observationId)) {
    throw new TypeError(
      "A valid producer-confirmed observation is required."
    );
  }

  if (!REVISION_COMPARISON_OUTCOMES.includes(input.outcome)) {
    throw new TypeError("Invalid comparison outcome.");
  }

  if (!validTimestamp(metadata.confirmedAt)) {
    throw new TypeError(
      "A valid confirmation timestamp is required."
    );
  }

  return {
    observationId: input.observationId,
    originalAudio: cleanAudioReference(input.originalAudio),
    revisedAudio: cleanAudioReference(input.revisedAudio),
    beforeNote: cleanNote(input.beforeNote),
    afterNote: cleanNote(input.afterNote),
    outcome: input.outcome,
    confirmedAt: metadata.confirmedAt,
    evidenceStatus: "producer-confirmed",
    audience: "producer",
  };
}

export function sanitizeProducerBeforeAfterVerifications(
  value,
  observations
) {
  if (!Array.isArray(value)) return [];

  const records = [];
  const seen = new Set();

  for (const entry of value) {
    if (records.length >= 100) break;

    if (!entry || typeof entry !== "object" ||
        Array.isArray(entry)) continue;

    if (entry.evidenceStatus !== "producer-confirmed" ||
        entry.audience !== "producer") continue;

    if (seen.has(entry.observationId)) continue;

    try {
      const record = createProducerBeforeAfterVerification(
        {
          ...entry,
          confirmedByProducer: true,
        },
        observations,
        { confirmedAt: entry.confirmedAt }
      );

      seen.add(record.observationId);
      records.push(record);
    } catch {
      // Ignore invalid or unrelated saved comparisons.
    }
  }

  return records;
}

export function getProducerBeforeAfterVerification(
  records,
  observations,
  observationId
) {
  return sanitizeProducerBeforeAfterVerifications(
    records,
    observations
  ).find(
    (record) => record.observationId === observationId
  ) ?? null;
}

export function upsertProducerBeforeAfterVerification(
  current,
  observations,
  input,
  metadata
) {
  const next = createProducerBeforeAfterVerification(
    input,
    observations,
    metadata
  );

  const existing = sanitizeProducerBeforeAfterVerifications(
    current,
    observations
  );

  return [
    ...existing.filter(
      (record) => record.observationId !== next.observationId
    ),
    next,
  ].slice(-100);
}