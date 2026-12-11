/**
 * SoulFrame V7.3 - Report evidence-source policy.
 *
 * Project provenance and audio availability are separate.
 * Unknown projects must never default to illustrative findings.
 * Analysis availability does not establish musical improvement.
 */

export function normalizeProjectOrigin(origin) {
  if (origin === "demo" || origin === "project") {
    return origin;
  }

  return "unknown";
}

export function getReportEvidenceContext({
  projectSession = null,
  reviewMode = "draft",
  draftAudioMetadata = null,
  humanizedAudioMetadata = null,
  draftAudioAnalysis = null,
  humanizedAudioAnalysis = null,
} = {}) {
  const projectOrigin = normalizeProjectOrigin(
    projectSession?.projectOrigin
  );

  const isComparison = reviewMode === "compare";

  const hasAudioContext = [
    draftAudioMetadata,
    humanizedAudioMetadata,
    draftAudioAnalysis,
    humanizedAudioAnalysis,
  ].some((value) => value !== null && value !== undefined);

  const draftAnalysisReady =
    draftAudioAnalysis?.status === "Ready";

  const revisedAnalysisReady =
    isComparison &&
    humanizedAudioAnalysis?.status === "Ready";

  const draftRecordingSilent =
    draftAudioAnalysis?.status === "Silent recording";

  const revisedRecordingSilent =
    isComparison &&
    humanizedAudioAnalysis?.status === "Silent recording";

  const recordingIntegrityBlocked =
    draftRecordingSilent || revisedRecordingSilent;

  const recordingIntegrityNote = draftRecordingSilent
    ? revisedRecordingSilent
      ? "Both decoded recordings are silent. Check both source files and export settings before continuing."
      : "The original decoded recording is silent. Check the source file and export settings before continuing."
    : revisedRecordingSilent
      ? "The revised decoded recording is silent. Check the source file and export settings before continuing."
      : null;

  const analysisComplete =
    draftAnalysisReady &&
    (!isComparison || revisedAnalysisReady);

  const analysisPartial =
    isComparison &&
    !analysisComplete &&
    (draftAnalysisReady || revisedAnalysisReady);

  const analysisState = analysisComplete
    ? "complete"
    : analysisPartial
      ? "partial"
      : "waiting";

  const includeDemoContent =
    projectOrigin === "demo" && !hasAudioContext;

  return {
    projectOrigin,
    reviewMode: isComparison ? "compare" : "draft",
    reportSource: includeDemoContent ? "demo" : "evidence",
    includeDemoContent,
    hasAudioContext,
    draftAnalysisReady,
    revisedAnalysisReady,
    analysisState,
    analysisComplete,
    draftRecordingSilent,
    revisedRecordingSilent,
    recordingIntegrityBlocked,
    recordingIntegrityNote,
  };
}