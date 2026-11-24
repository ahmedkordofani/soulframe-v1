import { sanitizeProducerBeforeAfterVerifications } from "../listening/producerBeforeAfterVerification.js";
import { sanitizeProducerRevisionProgress } from "../listening/producerRevisionProgress.js";
import { sanitizeStoredProducerObservations } from "../listening/producerObservations.js";
// SoulFrame V5.4.8 - Browser-local session persistence and backup helpers.
// Keep existing storage keys and backup format for backwards compatibility.
import { defaultProjectSession } from "../core/projectDefaults.js";

export function getSessionValue(projectSession, key) {
  const value = projectSession && projectSession[key];
  if (typeof value === "string" && value.trim()) return value.trim();
  return defaultProjectSession[key];
}
export function loadSavedSession() {
  if (typeof window === "undefined") return defaultProjectSession;
  try {
    const saved = window.localStorage.getItem("soulframe-project-session");
    return saved ? { ...defaultProjectSession, ...JSON.parse(saved) } : defaultProjectSession;
  } catch {
    return defaultProjectSession;
  }
}
export function loadSavedSetting(key, fallback) {
  if (typeof window === "undefined") return fallback;
  try {
    return window.localStorage.getItem(key) || fallback;
  } catch {
    return fallback;
  }
}
export function saveSetting(key, value) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore local storage failures so the app keeps working.
  }
}
export function loadSavedProjects() {
  if (typeof window === "undefined") return [];
  try {
    const saved = window.localStorage.getItem("soulframe-saved-projects");
    const parsed = saved ? JSON.parse(saved) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
export function saveSavedProjects(projects) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem("soulframe-saved-projects", JSON.stringify(projects));
  } catch {
    // Ignore local storage failures so the app keeps working.
  }
}
export function buildSavedProjectRecord(projectSession, reviewMode, selectedPreset, producerObservations, producerRevisionProgress, producerBeforeAfterVerifications) {
  const now = new Date().toISOString();
  const record = {
    id: `soulframe-${Date.now()}`,
    projectSession,
    reviewMode,
    selectedPreset,
    savedAt: now,
    title: getSessionValue(projectSession, "projectName"),
    client: getSessionValue(projectSession, "clientName"),
    stage: getSessionValue(projectSession, "currentStage"),
  };

  if (producerObservations !== undefined) {
    record.producerObservations = sanitizeStoredProducerObservations(producerObservations);
  }

  if (producerRevisionProgress !== undefined) {
    record.producerRevisionProgress = sanitizeProducerRevisionProgress(
      producerRevisionProgress,
      record.producerObservations ?? []
    );
  }

  if (producerBeforeAfterVerifications !== undefined) {
    record.producerBeforeAfterVerifications = sanitizeProducerBeforeAfterVerifications(
      producerBeforeAfterVerifications,
      record.producerObservations ?? []
    );
  }

  return record;
}
/**
 * SoulFrame V7.2 - Validate producer evidence at backup boundaries.
 * Preserve legacy project fields and optional evidence properties.
 * Never promote unconfirmed observations or unrelated comparisons.
 */
export function sanitizeSavedProjectEvidence(record) {
  if (
    !record ||
    typeof record !== "object" ||
    Array.isArray(record)
  ) {
    return record;
  }

  const next = { ...record };

  const hasField = (key) =>
    Object.prototype.hasOwnProperty.call(record, key);

  const observations = sanitizeStoredProducerObservations(
    record.producerObservations
  );

  if (hasField("producerObservations")) {
    next.producerObservations = observations;
  }

  if (hasField("producerRevisionProgress")) {
    next.producerRevisionProgress =
      sanitizeProducerRevisionProgress(
        record.producerRevisionProgress,
        observations
      );
  }

  if (hasField("producerBeforeAfterVerifications")) {
    next.producerBeforeAfterVerifications =
      sanitizeProducerBeforeAfterVerifications(
        record.producerBeforeAfterVerifications,
        observations
      );
  }

  return next;
}

export function buildSavedProjectsBackup(savedProjects) {
  return JSON.stringify(
    {
      app: "SoulFrame",
      type: "saved-projects-backup",
      version: "3.5",
      exportedAt: new Date().toISOString(),
      projects: Array.isArray(savedProjects)
        ? savedProjects.map(sanitizeSavedProjectEvidence)
        : savedProjects,
    },
    null,
    2
  );
}
export function parseSavedProjectsBackup(text) {
  try {
    const parsed = JSON.parse(text);
    if (!parsed || parsed.type !== "saved-projects-backup" || !Array.isArray(parsed.projects)) {
      return [];
    }
    return parsed.projects.map(sanitizeSavedProjectEvidence);
  } catch {
    return [];
  }
}
