/**
 * SoulFrame V6.5 - Producer-confirmed listening observations.
 *
 * Records human listening evidence separately from automated
 * audio measurements and suggested listening prompts.
 */

export const OBSERVATION_CATEGORIES = Object.freeze([
  "Vocals",
  "Timing",
  "Arrangement",
  "Instrumentation",
  "Texture",
  "Dynamics",
  "Other",
]);

export const OBSERVATION_SEVERITIES = Object.freeze([
  "Low",
  "Moderate",
  "High",
]);

export function parseObservationTimestamp(value) {
  if (typeof value !== "string") return null;

  const trimmed = value.trim();

  if (!/^\d{1,2}:\d{2}(?::\d{2})?$/.test(trimmed)) {
    return null;
  }

  const parts = trimmed.split(":").map(Number);

  if (parts.some((part) => !Number.isInteger(part))) {
    return null;
  }

  if (parts.length === 2) {
    const [minutes, seconds] = parts;

    if (seconds >= 60) return null;

    return minutes * 60 + seconds;
  }

  const [hours, minutes, seconds] = parts;

  if (minutes >= 60 || seconds >= 60) return null;

  return hours * 3600 + minutes * 60 + seconds;
}

export function createProducerObservation(input, metadata = {}) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new TypeError("Observation input must be an object.");
  }

  if (input.confirmedByProducer !== true) {
    throw new TypeError("Explicit producer confirmation is required.");
  }

  const timestampSeconds = parseObservationTimestamp(
    input.timestamp
  );

  if (timestampSeconds === null) {
    throw new TypeError("A valid listening timestamp is required.");
  }

  if (!OBSERVATION_CATEGORIES.includes(input.category)) {
    throw new TypeError("Invalid listening category.");
  }

  if (!OBSERVATION_SEVERITIES.includes(input.severity)) {
    throw new TypeError("Invalid observation severity.");
  }

  const observation = typeof input.observation === "string"
    ? input.observation.trim()
    : "";

  const suggestedAction = typeof input.suggestedAction === "string"
    ? input.suggestedAction.trim()
    : "";

  if (!observation || observation.length > 2000) {
    throw new TypeError("A valid listening observation is required.");
  }

  if (!suggestedAction || suggestedAction.length > 2000) {
    throw new TypeError("A valid suggested action is required.");
  }

  const id = typeof metadata.id === "string"
    ? metadata.id.trim()
    : "";

  if (!id) {
    throw new TypeError("A stable observation ID is required.");
  }

  const createdAt = metadata.createdAt;

  if (
    typeof createdAt !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T/.test(createdAt) ||
    !createdAt.endsWith("Z") ||
    !Number.isFinite(Date.parse(createdAt))
  ) {
    throw new TypeError("A valid creation timestamp is required.");
  }

  return {
    id,
    timestampSeconds,
    category: input.category,
    severity: input.severity,
    observation,
    suggestedAction,
    evidenceStatus: "producer-confirmed",
    createdAt,
  };
}
/**
 * Accept only valid producer-confirmed records when restoring or
 * saving local project snapshots. Never promote automated prompts.
 */
export function sanitizeStoredProducerObservations(value) {
  if (!Array.isArray(value)) return [];

  const observations = [];
  const ids = new Set();

  for (const entry of value) {
    if (observations.length >= 100) break;
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;

    const {
      id,
      timestampSeconds,
      category,
      severity,
      observation,
      suggestedAction,
      evidenceStatus,
      createdAt,
    } = entry;

    if (typeof id !== "string" || !id.trim() || id.length > 128 || ids.has(id)) continue;

    if (!Number.isSafeInteger(timestampSeconds) ||
        timestampSeconds < 0 ||
        timestampSeconds > 359999) continue;

    if (!OBSERVATION_CATEGORIES.includes(category)) continue;
    if (!OBSERVATION_SEVERITIES.includes(severity)) continue;

    if (typeof observation !== "string" ||
        !observation.trim() ||
        observation.length > 2000) continue;

    if (typeof suggestedAction !== "string" ||
        !suggestedAction.trim() ||
        suggestedAction.length > 2000) continue;

    if (evidenceStatus !== "producer-confirmed") continue;

    if (typeof createdAt !== "string" ||
        !/^\d{4}-\d{2}-\d{2}T/.test(createdAt) ||
        !createdAt.endsWith("Z") ||
        !Number.isFinite(Date.parse(createdAt))) continue;

    ids.add(id);

    observations.push({
      id,
      timestampSeconds,
      category,
      severity,
      observation: observation.trim(),
      suggestedAction: suggestedAction.trim(),
      evidenceStatus: "producer-confirmed",
      createdAt,
    });
  }

  return observations;
}
