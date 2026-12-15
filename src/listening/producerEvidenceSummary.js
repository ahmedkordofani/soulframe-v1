import { buildProducerRevisionTasks } from "./producerRevisionTasks.js";
import { sanitizeProducerRevisionProgress } from "./producerRevisionProgress.js";
import { sanitizeProducerBeforeAfterVerifications } from "./producerBeforeAfterVerification.js";
import { getRecordingReconnectionStatus } from "./recordingReconnection.js";

/**
 * Private, derived producer workflow evidence.
 * Recorded task progress is not bound to current recording identity.
 * A matching comparison is a prior human judgment, not delivery approval.
 */
export function buildProducerEvidenceSummary({
  reviewMode = "draft",
  observations = [],
  progress = [],
  verifications = [],
  originalMetadata = null,
  revisedMetadata = null,
  originalUrl = "",
  revisedUrl = "",
} = {}) {
  const tasks = buildProducerRevisionTasks(observations);
  const progressRecords = sanitizeProducerRevisionProgress(progress, observations);
  const comparisonRecords = sanitizeProducerBeforeAfterVerifications(verifications, observations);

  const progressById = new Map(
    progressRecords.map((record) => [record.observationId, record.status])
  );

  const recordedProgress = {
    pending: 0,
    "in-progress": 0,
    "needs-review": 0,
    verified: 0,
  };

  for (const task of tasks) {
    recordedProgress[progressById.get(task.id) ?? "pending"] += 1;
  }

  const currentOutcomes = {
    improved: 0,
    "partially-improved": 0,
    unchanged: 0,
    worsened: 0,
    inconclusive: 0,
  };

  let current = 0;
  const currentOutcomeById = new Map();

  if (reviewMode === "compare") {
    for (const record of comparisonRecords) {
      const originalMatch = getRecordingReconnectionStatus(
        record.originalAudio, originalMetadata, originalUrl
      ) === "fingerprint-match";

      const revisedMatch = getRecordingReconnectionStatus(
        record.revisedAudio, revisedMetadata, revisedUrl
      ) === "fingerprint-match";

      if (originalMatch && revisedMatch) {
        current += 1;
        currentOutcomes[record.outcome] += 1;
        currentOutcomeById.set(record.observationId, record.outcome);
      }
    }
  }

  // Compare independent records without treating either as automatic approval.
  const comparisonTaskAlignment = reviewMode === "compare" ? {
    verifiedWithoutCurrentComparison: 0,
    verifiedWithCurrentReviewOutcome: 0,
    openWithCurrentImprovedOutcome: 0,
  } : null;

  if (comparisonTaskAlignment) {
    for (const task of tasks) {
      const verified = progressById.get(task.id) === "verified";
      const outcome = currentOutcomeById.get(task.id);
      if (verified && !outcome) {
        comparisonTaskAlignment.verifiedWithoutCurrentComparison += 1;
      } else if (verified && outcome !== "improved") {
        comparisonTaskAlignment.verifiedWithCurrentReviewOutcome += 1;
      } else if (!verified && outcome === "improved") {
        comparisonTaskAlignment.openWithCurrentImprovedOutcome += 1;
      }
    }
  }

  return {
    audience: "producer",
    observationCount: tasks.length,
    recordedProgress,
    recordedOpenTaskCount: tasks.length - recordedProgress.verified,
    comparisonTaskAlignment,
    comparisons: {
      recorded: comparisonRecords.length,
      current,
      notCurrent: comparisonRecords.length - current,
      missing: tasks.length - comparisonRecords.length,
      currentOutcomes,
      currentReviewCount: current - currentOutcomes.improved,
    },
    producerApprovalRequired: true,
  };
}
