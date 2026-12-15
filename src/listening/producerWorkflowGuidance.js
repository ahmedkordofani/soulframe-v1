import { buildProducerEvidenceSummary } from "./producerEvidenceSummary.js";
import { getReportEvidenceContext } from "../report/reportEvidenceContext.js";

// Private, read-only workflow recommendations. Never modifies evidence.
export function buildProducerWorkflowGuidance({
  projectSession = null,
  reviewMode = "draft",
  observations = [],
  progress = [],
  verifications = [],
  originalMetadata = null,
  revisedMetadata = null,
  originalUrl = "",
  revisedUrl = "",
  draftAudioAnalysis = null,
  humanizedAudioAnalysis = null,
} = {}) {
  const context = getReportEvidenceContext({
    projectSession,
    reviewMode,
    draftAudioMetadata: originalMetadata,
    humanizedAudioMetadata: revisedMetadata,
    draftAudioAnalysis,
    humanizedAudioAnalysis,
  });

  const result = {
    audience: "producer",
    applicable: !context.includeDemoContent,
    analysisState: context.analysisState,
    recordingIntegrityBlocked: context.recordingIntegrityBlocked,
    summary: null,
    recommendations: [],
    producerApprovalRequired: true,
  };

  if (!result.applicable) return result;

  const summary = buildProducerEvidenceSummary({
    reviewMode: context.reviewMode,
    observations, progress, verifications,
    originalMetadata, revisedMetadata,
    originalUrl, revisedUrl,
  });
  result.summary = summary;

  const add = (id, title, detail) => {
    result.recommendations.push({ id, title, detail });
  };

  if (context.recordingIntegrityBlocked) {
    if (context.draftRecordingSilent) {
      add(
        "check-original-integrity",
        "Check the original recording",
        "The decoded original recording is silent. Verify the source file and export settings before continuing."
      );
    }

    if (context.revisedRecordingSilent) {
      add(
        "check-revised-integrity",
        "Check the revised recording",
        "The decoded revised recording is silent. Verify the source file and export settings before continuing."
      );
    }

    add(
      "producer-approval",
      "Producer approval required",
      "Resolve the recording integrity issue before musical assessment and delivery preparation."
    );

    return result;
  }

  if (!context.draftAnalysisReady) {
    add("analyze-original", "Analyze the original recording",
      "Complete original technical analysis before drawing technical conclusions.");
  }

  if (context.reviewMode === "compare" && !context.revisedAnalysisReady) {
    add("analyze-revised", "Analyze the revised recording",
      "Both recordings require completed technical analysis for a full technical comparison.");
  }

  if (summary.observationCount === 0) {
    add("confirm-observations", "Confirm listening observations",
      "Listen to the relevant recording and document what you actually hear. No recorded observations does not mean no issues exist.");
  }

  if (context.reviewMode === "compare") {
    if (summary.comparisons.notCurrent > 0) {
      add("reconnect-comparisons", "Review saved recording connections",
        "Reconnect the saved recordings and check both fingerprints. Unmatched or unconfirmed connections remain historical evidence.");
    }

    if (summary.comparisons.currentReviewCount > 0) {
      add("review-outcomes", "Review recorded listening outcomes",
        "Revisit partial, unchanged, worsened or inconclusive outcomes and decide whether further work is appropriate.");
    }

    if (summary.comparisons.missing > 0) {
      add("record-comparisons", "Record outstanding listening comparisons",
        "Listen to both recordings and document a conclusion for observations without a saved comparison.");
    }
  }

  const alignment = context.analysisComplete ? summary.comparisonTaskAlignment : null;

  if (summary.recordedOpenTaskCount > 0) {
    const detail = "Check pending, in-progress or needs-review tasks against the relevant audio and update progress yourself.";
    const improved = alignment?.openWithCurrentImprovedOutcome ?? 0;
    add("review-open-tasks", "Review recorded open revision tasks",
      improved > 0
        ? `${detail} Open tasks with an improved listening outcome for the matched recording pair: ${improved}. Assess progress explicitly.`
        : detail);
  }

  if (summary.recordedProgress.verified > 0) {
    const detail = "Saved task verification is not bound to recording fingerprints. Confirm its relevance to the current audio.";
    const missing = alignment?.verifiedWithoutCurrentComparison ?? 0;
    const review = alignment?.verifiedWithCurrentReviewOutcome ?? 0;
    const followUp = [];
    if (missing > 0) {
      followUp.push(`Recorded verified tasks without a current matched listening comparison: ${missing}.`);
    }
    if (review > 0) {
      followUp.push(`Recorded verified tasks with a matched outcome requiring review: ${review}.`);
    }
    add("recheck-verified-tasks", "Review recorded verification status",
      [detail, ...followUp].join(" "));
  }

  add("producer-approval", "Producer approval required",
    "Confirm musical suitability and final export checks before approving client delivery.");

  return result;
}
