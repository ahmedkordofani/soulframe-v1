import { getReportEvidenceContext } from "./reportEvidenceContext.js";

export function isReportAnalysisComplete(
  reviewMode,
  draftAnalysis,
  humanizedAnalysis
) {
  return getReportEvidenceContext({
    reviewMode,
    draftAudioAnalysis: draftAnalysis,
    humanizedAudioAnalysis: humanizedAnalysis,
  }).analysisComplete;
}

export function getReportComparisonEvidenceNote(
  reviewMode,
  draftAnalysis,
  humanizedAnalysis
) {
  if (reviewMode !== "compare") {
    return "Single-draft report path.";
  }

  const context = getReportEvidenceContext({
    reviewMode,
    draftAudioAnalysis: draftAnalysis,
    humanizedAudioAnalysis: humanizedAnalysis,
  });

  if (context.recordingIntegrityBlocked) {
    return `Before / After comparison withheld. ${context.recordingIntegrityNote}`;
  }

  if (!isReportAnalysisComplete(reviewMode, draftAnalysis, humanizedAnalysis)) {
    return "Before / After evidence pending: complete audio checks for both tracks.";
  }

  return "Both audio checks are complete. Producer comparison and approval are still required.";
}

export function getReportClientSummary(
  reviewMode,
  draftAnalysis,
  humanizedAnalysis,
  completedSummary
) {
  const context = getReportEvidenceContext({
    reviewMode,
    draftAudioAnalysis: draftAnalysis,
    humanizedAudioAnalysis: humanizedAnalysis,
  });

  if (context.recordingIntegrityBlocked) {
    return `${context.recordingIntegrityNote} Musical assessment and delivery preparation are withheld. Producer review and approval are required.`;
  }

  if (isReportAnalysisComplete(reviewMode, draftAnalysis, humanizedAnalysis)) {
    return completedSummary;
  }

  if (reviewMode === "compare") {
    return "This is a preliminary Before / After report preview. Audio checks for both tracks are not yet complete, so no conclusions about humanization improvements can be made.";
  }

  return "This is a preliminary draft report preview. Audio checks are not yet complete, so no conclusions about the track's humanization can be made.";
}
