/**
 * Evidence status reflects loaded browser analysis, not permission to send
 * materials to a client. Approval and final listening remain human decisions.
 */
export function getV54OutputEvidenceStatus(reviewMode, draftAnalysis, humanizedAnalysis) {
  const draftReady = draftAnalysis?.status === "Ready";
  const editReady = humanizedAnalysis?.status === "Ready";
  const isComparison = reviewMode === "compare";

  if (!draftReady) {
    return {
      label: "Preview only",
      description: "Analyze an original draft before treating any delivery material as review-backed.",
      needsAnalysis: true,
    };
  }

  if (isComparison && !editReady) {
    return {
      label: "Comparison incomplete",
      description: "The original draft has been analyzed. Add the humanized edit to finish the before/after review.",
      needsAnalysis: true,
    };
  }

  return {
    label: isComparison ? "Both versions analyzed" : "Draft analyzed",
    description: "Analysis is available. Listen through and approve the final files yourself before sharing anything with a client.",
    needsAnalysis: false,
  };
}
