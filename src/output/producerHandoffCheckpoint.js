// Producer-only presentation. No notes, filenames, hashes or approval are exported.
export function buildProducerHandoffCheckpoint(guidance) {
  if (guidance?.audience !== "producer" || guidance.applicable !== true) return null;

  const note = "Producer listening and approval are required. Recorded task verification is not bound to recording fingerprints and does not establish musical improvement.";
  const result = (status, detail, metrics = []) => ({
    audience: "producer", status, detail, metrics, note, producerApprovalRequired: true,
  });

  if (guidance.recordingIntegrityBlocked) {
    return result("Recording integrity requires review", "Resolve the recording integrity issue in Analyze before continuing delivery preparation.");
  }
  if (guidance.analysisState !== "complete") {
    return result("Technical analysis incomplete", "Complete the required technical analysis before assessing current revision and listening evidence.");
  }

  const summary = guidance.summary;
  if (summary?.audience !== "producer") return null;
  const metrics = [];
  const add = (label, count) => {
    if (!Number.isSafeInteger(count) || count < 0) return false;
    metrics.push({ label, count });
    return true;
  };
  if (!add("Confirmed observations", summary.observationCount) ||
      !add("Recorded open tasks", summary.recordedOpenTaskCount) ||
      !add("Recorded verified tasks", summary.recordedProgress?.verified)) return null;

  const comparison = summary.comparisonTaskAlignment !== null;
  if (comparison && (
      !add("Observations without a saved comparison", summary.comparisons?.missing) ||
      !add("Saved comparisons not matched to current audio", summary.comparisons?.notCurrent) ||
      !add("Matched outcomes requiring review", summary.comparisons?.currentReviewCount))) return null;

  if (summary.observationCount === 0) {
    return result("Confirm listening observations", "No observations have been recorded. That does not mean the recording has no issues; listen before approving delivery.", metrics);
  }
  if (metrics.some(({ label, count }) => !["Confirmed observations", "Recorded verified tasks"].includes(label) && count > 0)) {
    return result("Producer review outstanding", "Review outstanding revision tasks and any unresolved listening comparisons in Analyze. Update recorded progress yourself when appropriate.", metrics);
  }
  return result("Final producer check required", "No open tasks or unresolved comparisons are recorded for this review. Confirm the relevance of saved evidence, listen to the current audio and approve the final files yourself.", metrics);
}
