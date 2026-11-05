export function isReportAnalysisComplete(
  reviewMode,
  draftAnalysis,
  humanizedAnalysis
) {
  return (
    draftAnalysis?.status === "Ready" &&
    (reviewMode !== "compare" || humanizedAnalysis?.status === "Ready")
  );
}

export function getReportComparisonEvidenceNote(
  reviewMode,
  draftAnalysis,
  humanizedAnalysis
) {
  if (reviewMode !== "compare") {
    return "Single-draft report path.";
  }

  if (!isReportAnalysisComplete(reviewMode, draftAnalysis, humanizedAnalysis)) {
    return "Before / After evidence pending: complete audio checks for both tracks.";
  }

  return "Both audio checks are complete. Producer comparison and approval are still required.";
}
