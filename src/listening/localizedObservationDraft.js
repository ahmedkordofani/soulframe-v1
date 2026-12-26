import { getLocalizedAudioFindings, getSpectralAudioFindings, getTextureAudioFindings } from "../analysis/audioAnalysis.js";

// The existing observation schema accepts whole seconds, not fractional timecodes.
export function formatLocalizedObservationTimestamp(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0 || seconds >= 360000) return null;
  const whole = Math.floor(seconds);
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const remainder = whole % 60;
  const mm = String(minutes).padStart(2, "0");
  const ss = String(remainder).padStart(2, "0");
  return hours > 0 ? `${String(hours).padStart(2, "0")}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function isLocalizedDraftCurrent(binding, reviewMode, analysis, audioUrl) {
  return Boolean(binding &&
    reviewMode === "draft" &&
    analysis?.status === "Ready" &&
    typeof audioUrl === "string" &&
    audioUrl.startsWith("blob:") &&
    binding.analysis === analysis &&
    binding.audioUrl === audioUrl);
}

export function buildLocalizedObservationDraft({
  reviewMode, analysis, audioUrl, selection,
  timestamp, observation, suggestedAction, confirmed,
}) {
  // Comparisons remain independent review evidence. This observation form is
  // for the original draft only, and an old or copied scan cannot seed it.
  if (!isLocalizedDraftCurrent(selection, reviewMode, analysis, audioUrl)) {
    return { status: "unavailable" };
  }
  const finding = selection.finding;
  const belongsToLiveScan = [getLocalizedAudioFindings(analysis), getSpectralAudioFindings(analysis), getTextureAudioFindings(analysis)]
    .some((scan) => scan?.status === "ready" && scan.findings.includes(finding));
  if (!belongsToLiveScan) {
    return { status: "unavailable" };
  }
  const seedTimestamp = formatLocalizedObservationTimestamp(finding.startSeconds);
  if (seedTimestamp === null || typeof finding.nextAction !== "string" ||
      !finding.nextAction.trim() || finding.nextAction.length > 2000) {
    return { status: "unavailable" };
  }
  // Do not overwrite or associate a new timestamp with an existing listening note.
  if (timestamp !== "" || observation !== "" || suggestedAction !== "" || confirmed !== false) {
    return { status: "occupied" };
  }
  return {
    status: "ready",
    timestamp: seedTimestamp,
    suggestedAction: finding.nextAction,
    binding: { analysis, audioUrl },
  };
}
