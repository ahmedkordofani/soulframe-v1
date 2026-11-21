/**
 * SoulFrame V6.6 - Human-guided revision tasks.
 *
 * Converts validated producer-confirmed listening observations
 * into private revision tasks without inventing audio findings.
 */

import {
  sanitizeStoredProducerObservations,
} from "./producerObservations.js";

function formatTaskTimestamp(seconds) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remaining = seconds % 60;

  const pad = (value) => String(value).padStart(2, "0");

  if (hours > 0) {
    return `${hours}:${pad(minutes)}:${pad(remaining)}`;
  }

  return `${pad(minutes)}:${pad(remaining)}`;
}

export function buildProducerRevisionTasks(observations) {
  const confirmed = sanitizeStoredProducerObservations(
    observations
  );

  return confirmed
    .sort((a, b) => a.timestampSeconds - b.timestampSeconds)
    .map((entry) => ({
      id: entry.id,
      timestampSeconds: entry.timestampSeconds,
      timestamp: formatTaskTimestamp(entry.timestampSeconds),
      category: entry.category,
      severity: entry.severity,
      observation: entry.observation,
      action: entry.suggestedAction,
      evidenceStatus: "producer-confirmed",
      audience: "producer",
      createdAt: entry.createdAt,
    }));
}