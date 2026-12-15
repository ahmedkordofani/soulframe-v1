/**
 * SoulFrame V6.7 - Producer revision progress.
 *
 * Tracks revision state separately from confirmed observations.
 * Verification requires an explicit producer action.
 */

import {
  buildProducerRevisionTasks,
} from "./producerRevisionTasks.js";

export const REVISION_PROGRESS_STATUSES = Object.freeze([
  "pending",
  "in-progress",
  "needs-review",
  "verified",
]);

function validTimestamp(value) {
  return (
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}T.*Z$/.test(value) &&
    Number.isFinite(Date.parse(value))
  );
}

export function sanitizeProducerRevisionProgress(
  value,
  observations
) {
  if (!Array.isArray(value)) return [];

  const validIds = new Set(
    buildProducerRevisionTasks(observations).map(
      (task) => task.id
    )
  );

  const records = [];
  const seen = new Set();

  for (const entry of value) {
    if (records.length >= 100) break;

    if (!entry || typeof entry !== "object" ||
        Array.isArray(entry)) continue;

    const {
      observationId,
      status,
      updatedAt,
      verifiedAt,
    } = entry;

    if (typeof observationId !== "string" ||
        !validIds.has(observationId) ||
        seen.has(observationId)) continue;

    if (!REVISION_PROGRESS_STATUSES.includes(status)) {
      continue;
    }

    if (!validTimestamp(updatedAt)) continue;

    if (status === "verified" &&
        !validTimestamp(verifiedAt)) continue;

    if (status !== "verified" &&
        verifiedAt != null) continue;

    seen.add(observationId);

    records.push({
      observationId,
      status,
      updatedAt,
      verifiedAt: status === "verified"
        ? verifiedAt
        : null,
    });
  }

  return records;
}

export function getProducerRevisionStatus(
  progress,
  observations,
  observationId
) {
  const validIds = new Set(
    buildProducerRevisionTasks(observations).map(
      (task) => task.id
    )
  );

  if (!validIds.has(observationId)) return null;

  const records = sanitizeProducerRevisionProgress(
    progress,
    observations
  );

  return records.find(
    (entry) => entry.observationId === observationId
  )?.status ?? "pending";
}

/** Private display order only. Recorded progress is not recording-bound. */
export function buildPrioritizedProducerRevisionTasks(observations, progress = []) {
  const tasks = buildProducerRevisionTasks(observations);
  const statusById = new Map(
    sanitizeProducerRevisionProgress(progress, observations).map(
      (record) => [record.observationId, record.status]
    )
  );
  const severityRank = { High: 0, Moderate: 1, Low: 2 };

  return tasks.sort((a, b) => {
    const aVerified = statusById.get(a.id) === "verified";
    const bVerified = statusById.get(b.id) === "verified";
    if (aVerified !== bVerified) return Number(aVerified) - Number(bVerified);
    if (!aVerified) {
      const bySeverity = severityRank[a.severity] - severityRank[b.severity];
      if (bySeverity !== 0) return bySeverity;
    }
    return a.timestampSeconds - b.timestampSeconds;
  });
}

export function updateProducerRevisionProgress(
  progress,
  observations,
  observationId,
  status,
  options = {}
) {
  const tasks = buildProducerRevisionTasks(observations);
  const order = new Map(
    tasks.map((task, index) => [task.id, index])
  );

  if (!order.has(observationId)) {
    throw new TypeError(
      "A valid confirmed observation is required."
    );
  }

  if (!REVISION_PROGRESS_STATUSES.includes(status)) {
    throw new TypeError("Invalid revision progress status.");
  }

  const {
    verifiedByProducer = false,
    updatedAt = new Date().toISOString(),
  } = options;

  if (status === "verified" &&
      verifiedByProducer !== true) {
    throw new TypeError(
      "Explicit producer verification is required."
    );
  }

  if (!validTimestamp(updatedAt)) {
    throw new TypeError("Invalid progress timestamp.");
  }

  const existing = sanitizeProducerRevisionProgress(
    progress,
    observations
  );

  const nextRecord = {
    observationId,
    status,
    updatedAt,
    verifiedAt: status === "verified"
      ? updatedAt
      : null,
  };

  return [
    ...existing.filter(
      (entry) => entry.observationId !== observationId
    ),
    nextRecord,
  ].sort(
    (a, b) => order.get(a.observationId) -
      order.get(b.observationId)
  );
}