import { measureAudioBuffer } from "./audioMeasurements.js";
import { decodeAudioForAnalysis } from "./analysisAudioDecoder.js";
import { measureStereoBalance } from "./stereoBalance.js";
import { measureStereoCorrelation } from "./stereoCorrelation.js";
import { parseWavSourceMetadata } from "./wavSourceMetadata.js";
import { measurePcm16SourcePeak } from "./pcm16SourcePeak.js";
import { scanLocalizedAudioFindings } from "./localizedAudioFindings.js";
import { scanSpectralAudioFindings, getSpectralTextureFindings } from "./spectralAudioFindings.js";

/**
 * SoulFrame V5.4.6 - Browser audio analysis engine.
 *
 * Extracted without changing the existing proxy metrics, thresholds or report
 * contracts. These values support a producer's listening review; they are not
 * definitive AI-artifact detection or musical-quality measurements.
 *
 * loadAudioDuration and loadAudioHealthCheck require browser APIs. The other
 * functions can be imported independently for deterministic checks.
 */

function clampScore(value) {
  return Math.min(100, Math.max(0, Number(value) || 0));
}

function getScoreLabel(score) {
  const value = clampScore(score);
  if (value >= 90) return "Highly Humanized";
  if (value >= 75) return "Mostly Human";
  if (value >= 60) return "Moderate AI Presence";
  if (value >= 40) return "Strong Synthetic Presence";
  return "Heavy AI Artifacting";
}

function getDeliveryReadiness(score) {
  if (score >= 85) return "Nearly Ready";
  if (score >= 75) return "Close";
  return "Needs Work";
}

function formatFileSize(bytes) {
  if (!bytes) return "Unknown";
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDuration(seconds) {
  if (!Number.isFinite(seconds)) return "Reading...";
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = Math.floor(seconds % 60);
  return `${minutes}:${String(remainingSeconds).padStart(2, "0")}`;
}

function buildInitialAudioMetadata(file) {
  return { name: file.name, type: file.type || "Unknown audio type", size: file.size, duration: null };
}

function loadAudioDuration(audioUrl, setMetadata) {
  const audio = document.createElement("audio");
  let finished = false;

  const cleanup = () => {
    if (finished) return;

    finished = true;
    audio.onloadedmetadata = null;
    audio.onerror = null;
    audio.removeAttribute("src");
    audio.load();
  };

  audio.preload = "metadata";

  audio.onloadedmetadata = () => {
    if (finished) return;

    const duration = audio.duration;
    cleanup();

    setMetadata((current) =>
      current ? { ...current, duration } : current
    );
  };

  audio.onerror = () => {
    if (finished) return;

    cleanup();

    setMetadata((current) =>
      current ? { ...current, duration: Number.NaN } : current
    );
  };

  audio.src = audioUrl;

  return cleanup;
}

function amplitudeToDb(amplitude) {
  if (!amplitude || amplitude <= 0) return "-∞ dB";
  return `${(20 * Math.log10(amplitude)).toFixed(1)} dB`;
}

function getClippingRisk(peak) {
  if (peak >= 0.999) return "High";
  if (peak >= 0.97) return "Medium";
  return "Low";
}

function getDynamicsLabel(dynamicRange) {
  if (dynamicRange >= 0.22) return "Wide";
  if (dynamicRange >= 0.12) return "Moderate";
  return "Compressed";
}

function getBrightnessLabel(brightnessScore) {
  if (!Number.isFinite(brightnessScore)) return "Unknown";
  if (brightnessScore >= 0.42) return "Bright / Potentially Harsh";
  if (brightnessScore >= 0.25) return "Balanced";
  return "Dark / Warm";
}

function getTextureStabilityLabel(textureMovement) {
  if (!Number.isFinite(textureMovement)) return "Unknown";
  if (textureMovement >= 0.38) return "Unstable / Busy";
  if (textureMovement >= 0.18) return "Moderate Movement";
  return "Stable";
}

function getDecodedSignalStatus(peak) {
  return peak === 0 ? "Silent recording" : "Ready";
}

function isSilentRecording(analysis) {
  return analysis?.status === "Silent recording";
}

const SILENT_RECORDING_NOTE =
  "The decoded recording contains no non-zero audio samples. Musical assessment and delivery preparation are withheld. Check the source file and export settings before continuing.";

// Live producer-only screening stays outside the legacy serializable analysis contract.
// An analysis object is the identity of one completed recording; cloned or stored
// metadata cannot recover findings from an earlier recording.
const localizedFindingsByAnalysis = new WeakMap();
const spectralFindingsByAnalysis = new WeakMap();
const textureFindingsByAnalysis = new WeakMap();

function getLocalizedAudioFindings(analysis) {
  return localizedFindingsByAnalysis.get(analysis) ?? null;
}

function getSpectralAudioFindings(analysis) {
  return spectralFindingsByAnalysis.get(analysis) ?? null;
}

function getTextureAudioFindings(analysis) {
  return textureFindingsByAnalysis.get(analysis) ?? null;
}

async function loadAudioHealthCheck(audioUrl, setAnalysis, signal) {
  try {
    if (signal?.aborted) return;
    setAnalysis({ status: "Analyzing audio..." });
    const response = await fetch(audioUrl, { signal });
    if (signal?.aborted) return;
    const arrayBuffer = await response.arrayBuffer();
    if (signal?.aborted) return;
    const sourceWav = parseWavSourceMetadata(arrayBuffer);
    const sourcePcm16Peak = measurePcm16SourcePeak(arrayBuffer);
    const audioBuffer = await decodeAudioForAnalysis(arrayBuffer);
    if (signal?.aborted) return;
    const {
      peak, rms, dynamicRange, brightnessScore, zeroCrossingRate, textureMovement,
    } = measureAudioBuffer(audioBuffer);
    const stereoBalance = measureStereoBalance(audioBuffer);
    const stereoCorrelation = measureStereoCorrelation(audioBuffer);

    if (signal?.aborted) return;
    let localizedFindings = { status: "not-applicable" };
    if (peak > 0) {
      try {
        localizedFindings = await scanLocalizedAudioFindings(audioBuffer, { signal });
      } catch {
        if (signal?.aborted) return;
        // A screening failure is not evidence of a clean recording and does
        // not invalidate the independent legacy measurements.
        localizedFindings = { status: "unavailable" };
      }
    }
    if (signal?.aborted) return;
    let spectralFindings = { status: "not-applicable" };
    if (peak > 0) {
      try {
        // Reuse the same decoded PCM. Both private screens complete before
        // publishing the single live analysis identity.
        spectralFindings = await scanSpectralAudioFindings(audioBuffer, { signal });
      } catch {
        if (signal?.aborted) return;
        // A spectral failure or unsupported format does not imply a clean
        // spectrum and must not erase independent localized measurements.
        spectralFindings = { status: "unavailable" };
      }
    }
    if (signal?.aborted) return;
    const analysis = {
      status: getDecodedSignalStatus(peak),
      sampleRate: audioBuffer.sampleRate,
      sourceWav,
      sourcePcm16Peak,
      channels: audioBuffer.numberOfChannels,
      stereoBalance,
      stereoCorrelation,
      peak,
      peakDb: amplitudeToDb(peak),
      rms,
      averageEnergyDb: amplitudeToDb(rms),
      clippingRisk: getClippingRisk(peak),
      dynamics: peak === 0 ? "Not applicable" : getDynamicsLabel(dynamicRange),
      dynamicRange,
      brightnessScore,
      brightness: peak === 0 ? "Not applicable" : getBrightnessLabel(brightnessScore),
      zeroCrossingRate,
      textureMovement,
      textureStability: peak === 0 ? "Not applicable" : getTextureStabilityLabel(textureMovement),
    };
    localizedFindingsByAnalysis.set(analysis, localizedFindings);
    spectralFindingsByAnalysis.set(analysis, spectralFindings);
    textureFindingsByAnalysis.set(analysis, getSpectralTextureFindings(spectralFindings) ??
      { status: peak > 0 ? "unavailable" : "not-applicable" });
    setAnalysis(analysis);
  } catch {
    if (!signal?.aborted) {
      setAnalysis({ status: "Unavailable" });
    }
  }
}

// Advisory screening threshold, not a delivery standard.
const LOW_SIGNAL_PEAK_THRESHOLD = 0.001;

function getSignalIntegrityReviewClues(analysis) {
  if (analysis?.status !== "Ready") return [];

  const clues = [];

  if (analysis.stereoBalance?.status === "one-channel-silent") {
    const balance = analysis.stereoBalance;

    const channel = balance.leftRms === 0
      ? "Left channel"
      : balance.rightRms === 0
        ? "Right channel"
        : "One stereo channel";

    clues.push({
      title: "Silent stereo channel review",
      level: "Technical",
      note: `${channel} is silent. Verify the intended channel configuration, routing and export settings. This may be intentional and does not establish a musical defect.`,
    });
  }

  if (
    Number.isFinite(analysis.peak) &&
    analysis.peak > 0 &&
    analysis.peak <= LOW_SIGNAL_PEAK_THRESHOLD
  ) {
    clues.push({
      title: "Very low signal level",
      level: "Technical",
      note: "The decoded recording contains a non-zero signal with a sample peak at or below -60 dBFS. Verify audibility, gain staging and export settings. This advisory threshold is not a delivery standard or evidence of musical quality.",
    });
  }

  return clues;
}

function getAudioHealthRecommendation(analysis) {
  if (isSilentRecording(analysis)) return SILENT_RECORDING_NOTE;
  if (!analysis || analysis.status !== "Ready") return "Upload an audio file to generate real audio health notes.";
  if (
    analysis.clippingRisk === "High" &&
    analysis.sourcePcm16Peak &&
    Number.isFinite(analysis.sourcePcm16Peak.peak) &&
    analysis.sourcePcm16Peak.peak > 0 &&
    analysis.sourcePcm16Peak.peak <= 1 &&
    Number.isFinite(analysis.peak) &&
    analysis.peak > 1 &&
    Number.isFinite(analysis.sourcePcm16Peak.sampleRate) &&
    analysis.sourcePcm16Peak.sampleRate > 0 &&
    Number.isFinite(analysis.sampleRate) &&
    analysis.sampleRate > 0 &&
    analysis.sourcePcm16Peak.sampleRate !== analysis.sampleRate
  ) {
    return "Browser-resampled decoded audio exceeds 0 dBFS, while the original PCM16 sample peak does not. Sample-rate conversion can produce overshoot; this does not prove clipping in the stored PCM samples. Check the converted signal's headroom and true peak before delivery.";
  }
  if (analysis.clippingRisk === "High") return "The file is very close to clipping. Leave more headroom before the next humanization or mastering pass.";
  if (analysis.clippingRisk === "Medium") return "The file has limited headroom. Check loud sections before exporting the client version.";

  const integrityClues = getSignalIntegrityReviewClues(analysis);

  if (integrityClues.length) {
    return integrityClues.map((clue) => clue.note).join(" ");
  }
  if (analysis.brightness === "Bright / Potentially Harsh") return "The sample-transition brightness proxy is elevated. Listen for excessive high-frequency detail or sibilance. This indicator does not establish harshness or AI origin.";
  if (analysis.textureStability === "Unstable / Busy") return "The texture proxy is elevated. Sustained tones and amplitude variations can contribute to this result. Confirm any distracting movement by listening.";
  if (analysis.dynamics === "Compressed") return "The non-silent block RMS spread is relatively small. Listen to the intended dynamic contrast before deciding whether any changes are appropriate.";
  if (analysis.dynamics === "Wide") return "The non-silent block RMS spread is relatively large. Assess whether the dynamic contrast suits the intended musical presentation.";
  return "The current screening indicators show fewer review flags. This does not establish musical quality or delivery readiness. Continue with producer listening and final technical checks.";
}

function buildArtifactClues(analysis) {
  if (isSilentRecording(analysis)) return [{ title: "Silent recording", level: "Technical", note: SILENT_RECORDING_NOTE }];
  if (!analysis || analysis.status !== "Ready") {
    return [{ title: "Waiting for audio", level: "Waiting", note: "Upload audio to generate early artifact clues." }];
  }

  const clues = getSignalIntegrityReviewClues(analysis);

  if (analysis.brightness === "Bright / Potentially Harsh") {
    clues.push({
      title: "High-frequency detail review",
      level: "Review",
      note: "The sample-transition brightness proxy is elevated. Check tonal balance by listening; the indicator is not a direct spectral or harshness measurement.",
    });
  }

  if (analysis.textureStability === "Unstable / Busy") {
    clues.push({
      title: "Texture proxy review",
      level: "Review",
      note: "The texture proxy responds to sample sign transitions and block RMS variation. Even a sustained tone can produce a high score. Confirm any distracting movement by listening.",
    });
  }

  if (analysis.dynamics === "Compressed") {
    clues.push({
      title: "Block-level contrast review",
      level: "Review",
      note: "The measured non-silent block RMS spread is relatively small. This does not establish compression or emotional flatness. Assess contrast in musical context.",
    });
  }

  if (analysis.clippingRisk === "High" || analysis.clippingRisk === "Medium") {
    clues.push({
      title: "Headroom may affect perception",
      level: "Technical",
      note: "Limited decoded sample headroom warrants a technical check. Verify source integrity, audible distortion and export headroom before deciding on revisions.",
    });
  }

  if (!clues.length) {
    clues.push({
      title: "No flagged screening indicator",
      level: "Stable",
      note: "No configured clue threshold was triggered. This does not establish an absence of artifacts or musical problems. Continue with producer listening.",
    });
  }

  return clues;
}

function buildListeningFocusItems(analysis) {
  if (isSilentRecording(analysis)) return [SILENT_RECORDING_NOTE];
  if (!analysis || analysis.status !== "Ready") {
    return ["Upload audio to unlock a producer listening focus." ];
  }

  const focusItems = [];

  if (analysis.brightness === "Bright / Potentially Harsh") {
    focusItems.push("Listen closely to vocal sibilance, cymbal splash and bright synth layers for excessive high-frequency detail.");
  }

  if (analysis.textureStability === "Unstable / Busy") {
    focusItems.push("Check whether any audible texture movement supports the arrangement. The texture proxy does not establish AI origin or musical instability.");
  }

  if (analysis.dynamics === "Compressed") {
    focusItems.push("Look for places where the track needs more breath, contrast, or natural rise and fall.");
  }

  if (analysis.clippingRisk === "High" || analysis.clippingRisk === "Medium") {
    focusItems.push("Lower the gain or create more headroom before judging harshness or mastering loudness.");
  }

  if (!focusItems.length) {
    focusItems.push("Focus on performance realism, emotional transitions, arrangement intention, and whether the track feels alive.");
  }

  return focusItems.slice(0, 4);
}

function getHumanizationPriorityScore(analysis) {
  if (!analysis || analysis.status !== "Ready") return 0;

  let score = 25;

  if (analysis.brightness === "Bright / Potentially Harsh") score += 22;
  if (analysis.textureStability === "Unstable / Busy") score += 22;
  if (analysis.textureStability === "Moderate Movement") score += 10;
  if (analysis.dynamics === "Compressed") score += 18;
  if (analysis.clippingRisk === "High") score += 18;
  if (analysis.clippingRisk === "Medium") score += 10;

  const readinessScore = getTechnicalReadinessScore(analysis);
  if (readinessScore < 70) score += 12;
  if (readinessScore >= 90) score -= 8;

  return clampScore(score);
}

function getHumanizationPriorityLabel(score) {
  if (score >= 75) return "High Priority";
  if (score >= 50) return "Medium Priority";
  if (score > 0) return "Low Priority";
  return "Waiting for Audio";
}

function getHumanizationPriorityNote(analysis) {
  if (isSilentRecording(analysis)) return SILENT_RECORDING_NOTE;
  const score = getHumanizationPriorityScore(analysis);
  const label = getHumanizationPriorityLabel(score);

  if (label === "High Priority") {
    return "The signal-based screening suggests a higher priority for focused listening and technical review. Confirm any audible concerns before deciding whether humanization or export adjustments are needed.";
  }

  if (label === "Medium Priority") {
    return "The signal-based screening indicates areas worth reviewing by ear. Confirm whether any tonal, textural or dynamic concerns are audible before deciding on revisions.";
  }

  if (label === "Low Priority") {
    return "The current signal-based screening suggests a lower review priority. Producer listening and final technical checks remain necessary before deciding whether further revisions are needed.";
  }

  return "Upload audio to generate a humanization priority score.";
}

function buildSectionReviewNotes(analysis) {
  if (isSilentRecording(analysis)) return [{ section: "Recording integrity", note: SILENT_RECORDING_NOTE }];
  if (!analysis || analysis.status !== "Ready") {
    return [
      { section: "Intro", note: "Upload audio to generate section-by-section review notes." },
      { section: "Verse", note: "Waiting for audio analysis." },
      { section: "Chorus", note: "Waiting for audio analysis." },
      { section: "Bridge", note: "Waiting for audio analysis." },
      { section: "Outro", note: "Waiting for audio analysis." },
    ];
  }

  const bright = analysis.brightness === "Bright / Potentially Harsh";
  const busy = analysis.textureStability === "Unstable / Busy";
  const compressed = analysis.dynamics === "Compressed";
  const headroomRisk = analysis.clippingRisk === "High" || analysis.clippingRisk === "Medium";

  return [
    {
      section: "Intro",
      note: busy
        ? "Check whether the opening texture feels intentional or immediately too busy/generated. Simplify the first impression if needed."
        : "Check whether the intro creates a clear emotional doorway into the track rather than simply starting the loop.",
    },
    {
      section: "Verse",
      note: bright
        ? "Listen for metallic vocal edges, sharp sibilance, or brittle upper harmonics in the main storytelling section."
        : "Focus on vocal realism, phrasing, groove pocket, and whether the verse feels performed rather than generated.",
    },
    {
      section: "Chorus",
      note: compressed
        ? "Check whether the chorus lifts emotionally or stays flat because the dynamics are too tight. Add contrast if needed."
        : "Make sure the chorus has a natural lift, emotional arrival, and enough width without losing the song's core feeling.",
    },
    {
      section: "Bridge / Breakdown",
      note: busy
        ? "Use this section to reset the ear. Reduce unnecessary movement if the texture feels artificially restless."
        : "Check whether the bridge gives the listener a meaningful change in emotion, space, or arrangement tension.",
    },
    {
      section: "Outro",
      note: headroomRisk
        ? "Check the final loud moments for clipping, harshness, or over-limited decay before export."
        : "Make sure the ending feels intentional, musical, and emotionally resolved rather than abruptly generated.",
    },
  ];
}

function buildHumanizationActionPlan(analysis) {
  if (isSilentRecording(analysis)) return [{ priority: "Review", action: "Check the source recording", detail: SILENT_RECORDING_NOTE }];
  if (!analysis || analysis.status !== "Ready") {
    return [{ priority: "Waiting", action: "Upload audio", detail: "Upload an audio file to generate a humanization action plan." }];
  }

  const actions = [];

  if (analysis.brightness === "Bright / Potentially Harsh") {
    actions.push({
      priority: "High",
      action: "Smooth harsh top-end",
      detail: "Listen for excessive sibilance, cymbal splash or distracting high-frequency detail. Consider EQ, de-essing or subtle saturation if an audible concern is confirmed.",
    });
  }

  if (analysis.textureStability === "Unstable / Busy") {
    actions.push({
      priority: "High",
      action: "Stabilize generated texture",
      detail: "Investigate the texture indicator through listening. If distracting movement is confirmed, consider simplifying background layers or reducing competing motion. The indicator does not establish AI origin.",
    });
  }

  if (analysis.dynamics === "Compressed") {
    actions.push({
      priority: "Medium",
      action: "Restore emotional movement",
      detail: "Review section contrast and the intended dynamic expression. Consider changes to arrangement or limiting if listening confirms that additional movement is appropriate.",
    });
  }

  if (analysis.clippingRisk === "High" || analysis.clippingRisk === "Medium") {
    actions.push({
      priority: analysis.clippingRisk === "High" ? "High" : "Medium",
      action: "Create safer headroom",
      detail: "Check source integrity, peak headroom and audible distortion. If additional headroom is needed, consider lowering gain or rebalancing loud sections before final export checks.",
    });
  }

  if (!actions.length) {
    actions.push({
      priority: "Low",
      action: "Focus on musical realism",
      detail: "The current screening indicators suggest fewer technical review flags. Listen to phrasing, arrangement, transitions and groove before deciding whether any creative changes are needed.",
    });
  }

  return actions.slice(0, 5);
}

function getHumanizationDelta(draftAnalysis, humanizedAnalysis) {
  if (isSilentRecording(draftAnalysis) || isSilentRecording(humanizedAnalysis)) {
    return [{
      label: "Comparison withheld",
      status: "Needs Review",
      note: "At least one decoded recording is silent. Check recording integrity before comparing musical screening indicators.",
    }];
  }
  if (
    !draftAnalysis ||
    !humanizedAnalysis ||
    draftAnalysis.status !== "Ready" ||
    humanizedAnalysis.status !== "Ready"
  ) {
    return [{
      label: "Waiting for comparison",
      status: "Waiting",
      note: "Complete technical analysis of both recordings before comparing indicators.",
    }];
  }

  const draftPriority = getHumanizationPriorityScore(draftAnalysis);
  const humanizedPriority = getHumanizationPriorityScore(humanizedAnalysis);
  const draftReadiness = getTechnicalReadinessScore(draftAnalysis);
  const humanizedReadiness = getTechnicalReadinessScore(humanizedAnalysis);
  const deltaItems = [];

  deltaItems.push({
    label: "Humanization Priority",
    status: humanizedPriority < draftPriority
      ? "Lower review priority"
      : humanizedPriority > draftPriority
        ? "Higher review priority"
        : "Unchanged",
    note: `Priority moved from ${draftPriority}/100 to ${humanizedPriority}/100. This is a signal-based review heuristic, not a measure of musical improvement.`,
  });

  deltaItems.push({
    label: "Technical Readiness",
    status: humanizedReadiness > draftReadiness
      ? "Higher heuristic score"
      : humanizedReadiness < draftReadiness
        ? "Lower heuristic score"
        : "Unchanged",
    note: `Readiness moved from ${draftReadiness}/100 to ${humanizedReadiness}/100. This heuristic does not establish delivery approval or musical quality.`,
  });

  if (draftAnalysis.brightness !== humanizedAnalysis.brightness) {
    deltaItems.push({
      label: "Brightness Profile",
      status: humanizedAnalysis.brightness === "Bright / Potentially Harsh"
        ? "Needs Review"
        : "Changed",
      note: `Brightness indicator changed from ${draftAnalysis.brightness || "Unknown"} to ${humanizedAnalysis.brightness || "Unknown"}. Confirm the suitability of the tonal balance by listening.`,
    });
  }

  if (draftAnalysis.textureStability !== humanizedAnalysis.textureStability) {
    deltaItems.push({
      label: "Texture Stability",
      status: humanizedAnalysis.textureStability === "Unstable / Busy"
        ? "Needs Review"
        : "Changed",
      note: `Texture indicator changed from ${draftAnalysis.textureStability || "Unknown"} to ${humanizedAnalysis.textureStability || "Unknown"}. This does not establish AI origin or arrangement quality.`,
    });
  }

  if (draftAnalysis.clippingRisk !== humanizedAnalysis.clippingRisk) {
    const validRisks = ["Low", "Medium", "High"];

    const risksKnown =
      validRisks.includes(draftAnalysis.clippingRisk) &&
      validRisks.includes(humanizedAnalysis.clippingRisk);

    const draftRisk = getRiskRank(draftAnalysis.clippingRisk);
    const revisedRisk = getRiskRank(humanizedAnalysis.clippingRisk);

    deltaItems.push({
      label: "Headroom / Clipping Risk",
      status: !risksKnown
        ? "Unknown"
        : revisedRisk < draftRisk
          ? "Lower estimated risk"
          : revisedRisk > draftRisk
            ? "Higher estimated risk"
            : "Unchanged",
      note: `Estimated clipping risk changed from ${draftAnalysis.clippingRisk || "Unknown"} to ${humanizedAnalysis.clippingRisk || "Unknown"}. Confirm source integrity and audible distortion separately.`,
    });
  }

  if (draftAnalysis.dynamics !== humanizedAnalysis.dynamics) {
    const validDynamics = ["Compressed", "Moderate", "Wide"];

    const dynamicsKnown =
      validDynamics.includes(draftAnalysis.dynamics) &&
      validDynamics.includes(humanizedAnalysis.dynamics);

    deltaItems.push({
      label: "Dynamic Feel",
      status: !dynamicsKnown
        ? "Unknown"
        : humanizedAnalysis.dynamics === "Compressed"
          ? "Needs Review"
          : "Changed",
      note: `Dynamics indicator changed from ${draftAnalysis.dynamics || "Unknown"} to ${humanizedAnalysis.dynamics || "Unknown"}. Wider or narrower dynamics are not inherently better; assess them in musical context.`,
    });
  }

  return deltaItems.slice(0, 6);
}

function getTechnicalFormatNotes(analysis) {
  if (isSilentRecording(analysis)) return [SILENT_RECORDING_NOTE];
  if (!analysis || analysis.status !== "Ready") return [];

  const notes = getSignalIntegrityReviewClues(analysis)
    .map((clue) => clue.note);

  notes.push("Technical readiness is an automated screening estimate based on browser-decoded measurements, not a verified source-file clipping or true-peak assessment. Producer listening and final export checks are still required.");

  if (analysis.channels === 1) {
    notes.push("The decoded audio contains one channel. Check the intended channel format and stereo presentation before delivery.");
  }

  if (analysis.channels && analysis.channels >= 2) {
    notes.push("The decoded audio contains two or more channels. Verify the intended channel layout, stereo presentation and mono compatibility by listening.");
  }

  const sourceRate = analysis.sourceWav?.sampleRate;

  if (Number.isFinite(sourceRate) && sourceRate > 0) {
    if (sourceRate < 44100) {
      notes.push("The original WAV sample rate is below 44.1 kHz. Check the intended delivery requirements. Upsampling alone does not restore missing audio detail.");
    } else {
      notes.push("The original WAV sample rate is at least 44.1 kHz. Confirm compatibility with the intended delivery requirements.");
    }
  } else {
    notes.push("The original source sample rate has not been verified. The decoded analysis sample rate does not establish the original file format or delivery suitability.");
  }

  if (analysis.clippingRisk === "High" || analysis.clippingRisk === "Medium") {
    notes.push("Headroom should be checked before sending this to a client or mastering stage.");
  }

  return notes;
}

function getTechnicalReadinessScore(analysis) {
  if (!analysis || analysis.status !== "Ready") return null;

  // Preserve the established 44.1 kHz screening calibration.
  // Decoder configuration is not evidence of recording quality.
  let score = 80;

  if (analysis.clippingRisk === "High") score -= 30;
  if (analysis.clippingRisk === "Medium") score -= 15;
  if (analysis.clippingRisk === "Low") score += 5;

  if (analysis.dynamics === "Compressed") score -= 12;
  if (analysis.dynamics === "Moderate") score += 5;
  if (analysis.dynamics === "Wide") score += 8;


  if (analysis.channels === 1) score -= 5;
  if (analysis.channels && analysis.channels >= 2) score += 5;

  return clampScore(score);
}

function getTechnicalReadinessLabel(score) {
  if (score === null) return "Waiting for audio";
  if (score >= 85) return "Strong Technical Indicators";
  if (score >= 70) return "Mostly Stable";
  if (score >= 55) return "Needs Technical Check";
  return "Priority Technical Review";
}

function formatStereoBalance(balance) {
  if (!balance || typeof balance !== "object") {
    return "Measurement unavailable";
  }

  if (balance.status === "measured") {
    if (!Number.isFinite(balance.balanceDb)) {
      return "Measurement unavailable";
    }

    if (Math.abs(balance.balanceDb) < 0.005) {
      return "0.00 dB RMS difference";
    }

    const louder = balance.balanceDb > 0 ? "Left" : "Right";
    return `${louder} +${Math.abs(balance.balanceDb).toFixed(2)} dB RMS`;
  }

  if (balance.status === "silent") {
    return "Silent stereo audio";
  }

  if (balance.status === "one-channel-silent") {
    if (balance.leftRms === 0) return "Left channel silent";
    if (balance.rightRms === 0) return "Right channel silent";
    return "One channel silent";
  }

  if (balance.status === "not-applicable") {
    return balance.channelCount === 1
      ? "Not applicable (mono)"
      : "Not applicable (multichannel)";
  }

  return "Measurement unavailable";
}

function formatStereoCorrelation(data) {
  if (!data || typeof data !== "object") {
    return "Measurement unavailable";
  }

  if (data.status === "measured") {
    if (!Number.isFinite(data.correlation)) {
      return "Measurement unavailable";
    }

    const value = Math.abs(data.correlation) < 0.005
      ? 0
      : data.correlation;

    return `${value.toFixed(2)} (zero-lag)`;
  }

  if (data.status === "silent") {
    return "Silent stereo audio";
  }

  if (data.status === "one-channel-silent") {
    return "One channel silent";
  }

  if (data.status === "not-applicable") {
    return data.channelCount === 1
      ? "Not applicable (mono)"
      : "Not applicable (multichannel)";
  }

  return "Measurement unavailable";
}

function buildAudioFactRows(metadata, analysis, label, { includeStereoBalance = false, includeStereoCorrelation = false, includeSourceWav = false, includeEvidenceClassification = false } = {}) {
  const rows = [];

  function addRow(evidenceType, row) {
    rows.push(
      includeEvidenceClassification
        ? { ...row, evidenceType }
        : row
    );
  }
  if (metadata) {
    addRow("measurement", { label: `${label} Duration`, value: formatDuration(metadata.duration) });
    addRow("measurement", { label: `${label} Size`, value: formatFileSize(metadata.size) });
  }
  const silent = isSilentRecording(analysis);

  if (analysis && (analysis.status === "Ready" || silent)) {
    if (silent) {
      addRow("status", { label: `${label} Analysis`, value: analysis.status });
    }

    addRow("measurement", { label: includeSourceWav ? `${label} Decoded Peak` : `${label} Peak`, value: analysis.peakDb });

    if (!silent) {
      addRow("heuristic", { label: `${label} Clipping Risk`, value: analysis.clippingRisk });
      addRow("heuristic", { label: `${label} Dynamics`, value: analysis.dynamics });
    }
    if (analysis.sampleRate) addRow("measurement", { label: includeSourceWav ? `${label} Decoded Analysis Sample Rate` : `${label} Sample Rate`, value: `${analysis.sampleRate} Hz` });
    if (analysis.channels) addRow("measurement", { label: includeSourceWav ? `${label} Decoded Channels` : `${label} Channels`, value: `${analysis.channels}` });
    if (includeSourceWav && analysis.sourceWav) {
      addRow("measurement", { label: `${label} Source WAV Sample Rate`, value: `${analysis.sourceWav.sampleRate} Hz` });
      addRow("measurement", { label: `${label} Source WAV Bit Depth`, value: `${analysis.sourceWav.bitDepth}-bit` });
      addRow("measurement", { label: `${label} Source WAV Channels`, value: `${analysis.sourceWav.channels}` });
      addRow("measurement", { label: `${label} Source WAV Encoding`, value: analysis.sourceWav.encoding });
      if (analysis.sourcePcm16Peak) {
        const peakDb = analysis.sourcePcm16Peak.peakDb;
        addRow("measurement", {
          label: `${label} Source PCM16 Sample Peak`,
          value: peakDb === null ? "Silent" : `${peakDb.toFixed(2)} dBFS`,
        });
      }
    }
    if (!silent) {
      addRow("heuristic", { label: `${label} Technical Readiness`, value: `${getTechnicalReadinessScore(analysis)}/100` });
      if (analysis.brightness) addRow("heuristic", { label: `${label} Brightness`, value: analysis.brightness });
      if (analysis.textureStability) addRow("heuristic", { label: `${label} Texture Stability`, value: analysis.textureStability });
    }
    if (includeStereoBalance && analysis.stereoBalance) {
      addRow("measurement", { label: `${label} Stereo Balance`, value: formatStereoBalance(analysis.stereoBalance) });
    }
    if (includeStereoCorrelation && analysis.stereoCorrelation) {
      addRow("measurement", { label: `${label} Stereo Correlation`, value: formatStereoCorrelation(analysis.stereoCorrelation) });
    }
  } else if (analysis) {
    addRow("status", { label: `${label} Analysis`, value: analysis.status });
  }
  return rows;
}

function buildAudioFactsSentence(metadata, analysis, label = "uploaded file") {
  const facts = [];
  if (metadata) {
    facts.push(`duration is ${formatDuration(metadata.duration)}`);
    facts.push(`file size is ${formatFileSize(metadata.size)}`);
  }
  if (isSilentRecording(analysis)) {
    facts.push("decoded recording is silent");
    facts.push(`peak level is ${analysis.peakDb}`);
    if (analysis.sampleRate) facts.push(`sample rate is ${analysis.sampleRate} Hz`);
    if (analysis.channels) facts.push(`channels detected: ${analysis.channels}`);
    facts.push("musical screening scores are withheld");
  }

  if (analysis && analysis.status === "Ready") {
    facts.push(`peak level is ${analysis.peakDb}`);
    facts.push(`clipping risk is ${analysis.clippingRisk.toLowerCase()}`);
    facts.push(`dynamics are ${analysis.dynamics.toLowerCase()}`);
    if (analysis.sampleRate) facts.push(`sample rate is ${analysis.sampleRate} Hz`);
    if (analysis.channels) facts.push(`channels detected: ${analysis.channels}`);
    facts.push(`technical readiness is ${getTechnicalReadinessScore(analysis)}/100`);
    if (analysis.brightness) facts.push(`brightness profile is ${analysis.brightness.toLowerCase()}`);
    if (analysis.textureStability) facts.push(`texture stability is ${analysis.textureStability.toLowerCase()}`);
  }
  if (!facts.length) return "";
  return `I also checked the real audio file. The ${label} ${facts.join(", ")}.`;
}

function buildArtifactClueSentence(analysis) {
  if (isSilentRecording(analysis)) return SILENT_RECORDING_NOTE;
  if (!analysis || analysis.status !== "Ready") return "";
  const clues = buildArtifactClues(analysis).filter((clue) => clue.level !== "Stable" && clue.level !== "Waiting");
  if (!clues.length) return "The early artifact clue scan did not flag any obvious technical warning signs.";
  const clueTitles = clues.slice(0, 3).map((clue) => clue.title.toLowerCase()).join(", ");
  return `The early artifact clue scan suggests checking for ${clueTitles}.`;
}

function parseDbValue(dbValue) {
  if (typeof dbValue !== "string" || dbValue.includes("∞")) return null;
  const parsed = Number.parseFloat(dbValue.replace("dB", ""));
  return Number.isFinite(parsed) ? parsed : null;
}

function getRiskRank(risk) {
  if (risk === "High") return 3;
  if (risk === "Medium") return 2;
  if (risk === "Low") return 1;
  return 0;
}

function getDynamicsRank(dynamics) {
  if (dynamics === "Wide") return 3;
  if (dynamics === "Moderate") return 2;
  if (dynamics === "Compressed") return 1;
  return 0;
}

function getComparisonLabel(beforeValue, afterValue, lowerIsBetter = false) {
  if (beforeValue === null || afterValue === null) return "Needs both files";
  if (beforeValue === afterValue) return "No major change";
  const improved = lowerIsBetter ? afterValue < beforeValue : afterValue > beforeValue;
  return improved ? "Improved" : "Changed";
}

function buildBeforeAfterComparison(draftMetadata, humanizedMetadata, draftAnalysis, humanizedAnalysis) {
  if (!draftMetadata || !humanizedMetadata || !draftAnalysis || !humanizedAnalysis) return [];
  if (draftAnalysis.status !== "Ready" || humanizedAnalysis.status !== "Ready") return [];

  const draftDuration = Number.isFinite(draftMetadata.duration) ? draftMetadata.duration : null;
  const editDuration = Number.isFinite(humanizedMetadata.duration) ? humanizedMetadata.duration : null;
  const durationChange = draftDuration !== null && editDuration !== null ? editDuration - draftDuration : null;
  const draftPeak = parseDbValue(draftAnalysis.peakDb);
  const editPeak = parseDbValue(humanizedAnalysis.peakDb);
  const headroomChange = draftPeak !== null && editPeak !== null ? editPeak - draftPeak : null;

  // Numerical and categorical changes do not establish
  // musical improvement or producer approval.
  const rawPeakVerdict =
    Number.isFinite(draftPeak) && Number.isFinite(editPeak)
      ? getComparisonLabel(draftPeak, editPeak, true)
      : "Unknown";

  const peakVerdict = rawPeakVerdict === "Improved"
    ? "Changed"
    : rawPeakVerdict;

  const validRisks = ["Low", "Medium", "High"];

  const risksKnown =
    validRisks.includes(draftAnalysis.clippingRisk) &&
    validRisks.includes(humanizedAnalysis.clippingRisk);

  const draftRiskRank = getRiskRank(draftAnalysis.clippingRisk);
  const editRiskRank = getRiskRank(humanizedAnalysis.clippingRisk);

  const riskVerdict = !risksKnown
    ? "Unknown"
    : editRiskRank < draftRiskRank
      ? "Lower estimated risk"
      : editRiskRank > draftRiskRank
        ? "Higher estimated risk"
        : "Unchanged";

  const validDynamics = ["Compressed", "Moderate", "Wide"];

  const dynamicsKnown =
    validDynamics.includes(draftAnalysis.dynamics) &&
    validDynamics.includes(humanizedAnalysis.dynamics);

  const dynamicsVerdict = !dynamicsKnown
    ? "Unknown"
    : getDynamicsRank(draftAnalysis.dynamics) ===
        getDynamicsRank(humanizedAnalysis.dynamics)
      ? "Unchanged"
      : "Changed";

  return [
    { label: "Duration Change", before: draftDuration !== null ? formatDuration(draftDuration) : "Unknown", after: editDuration !== null ? formatDuration(editDuration) : "Unknown", change: durationChange !== null ? `${durationChange >= 0 ? "+" : ""}${durationChange.toFixed(1)} sec` : "Unknown", verdict: durationChange === null ? "Unknown" : Math.abs(durationChange) <= 2 ? "Nearly matched" : "Changed" },
    { label: "Peak / Headroom", before: draftAnalysis.peakDb, after: humanizedAnalysis.peakDb, change: headroomChange !== null ? `${headroomChange >= 0 ? "+" : ""}${headroomChange.toFixed(1)} dB` : "Unknown", verdict: peakVerdict },
    { label: "Clipping Risk", before: draftAnalysis.clippingRisk, after: humanizedAnalysis.clippingRisk, change: `${draftAnalysis.clippingRisk} → ${humanizedAnalysis.clippingRisk}`, verdict: riskVerdict },
    { label: "Dynamics", before: draftAnalysis.dynamics, after: humanizedAnalysis.dynamics, change: `${draftAnalysis.dynamics} → ${humanizedAnalysis.dynamics}`, verdict: dynamicsVerdict },
  ];
}

function getBeforeAfterImprovementScore(draftAnalysis, humanizedAnalysis) {
  if (!draftAnalysis || !humanizedAnalysis) return null;
  if (draftAnalysis.status !== "Ready" || humanizedAnalysis.status !== "Ready") return null;

  let score = 50;
  const draftPeak = parseDbValue(draftAnalysis.peakDb);
  const editPeak = parseDbValue(humanizedAnalysis.peakDb);
  const clippingChange = getRiskRank(draftAnalysis.clippingRisk) - getRiskRank(humanizedAnalysis.clippingRisk);
  const dynamicsChange = getDynamicsRank(humanizedAnalysis.dynamics) - getDynamicsRank(draftAnalysis.dynamics);

  score += clippingChange * 15;
  score += dynamicsChange * 12;

  if (draftPeak !== null && editPeak !== null) {
    const extraHeadroom = draftPeak - editPeak;
    if (extraHeadroom >= 1) score += 12;
    else if (extraHeadroom >= 0.3) score += 6;
    else if (extraHeadroom <= -1) score -= 10;
  }

  return clampScore(score);
}

function getBeforeAfterImprovementLabel(score) {
  if (score === null) return "Waiting for both files";
  if (score >= 80) return "Strong Technical Improvement";
  if (score >= 65) return "Clear Technical Improvement";
  if (score >= 50) return "Subtle Technical Improvement";
  return "Needs Another Pass";
}

export {
  getDecodedSignalStatus,
  clampScore,
  getScoreLabel,
  getDeliveryReadiness,
  formatFileSize,
  formatDuration,
  buildInitialAudioMetadata,
  loadAudioDuration,
  amplitudeToDb,
  getClippingRisk,
  getDynamicsLabel,
  getBrightnessLabel,
  getTextureStabilityLabel,
  loadAudioHealthCheck,
  getLocalizedAudioFindings,
  getSpectralAudioFindings,
  getTextureAudioFindings,
  getAudioHealthRecommendation,
  buildArtifactClues,
  buildListeningFocusItems,
  getHumanizationPriorityScore,
  getHumanizationPriorityLabel,
  getHumanizationPriorityNote,
  buildSectionReviewNotes,
  buildHumanizationActionPlan,
  getHumanizationDelta,
  getTechnicalFormatNotes,
  getTechnicalReadinessScore,
  getTechnicalReadinessLabel,
  buildAudioFactRows,
  buildAudioFactsSentence,
  buildArtifactClueSentence,
  parseDbValue,
  getRiskRank,
  getDynamicsRank,
  getComparisonLabel,
  buildBeforeAfterComparison,
  getBeforeAfterImprovementScore,
  getBeforeAfterImprovementLabel,
};
