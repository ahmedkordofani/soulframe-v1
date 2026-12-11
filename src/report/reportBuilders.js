import { getReportEvidenceContext } from "./reportEvidenceContext.js";

/**
 * SoulFrame V5.4.7 - Pure report builders.
 * The report output contracts and thresholds are unchanged from V5.4.6.
 * Audio metrics are listening aids, not validated AI-artifact detection.
 */
import {
  getHumanizationPriorityScore,
  getHumanizationPriorityLabel,
  buildArtifactClueSentence,
} from "../analysis/audioAnalysis.js";
import { defaultProjectSession } from "../core/projectDefaults.js";

export function normalizeV42Text(value) {
  return String(value || "").toLowerCase();
}

export function detectV42GenreFocus(projectSession = {}) {
  const context = [
    projectSession.projectName,
    projectSession.trackType,
    projectSession.clientGoal,
    projectSession.mainConcern,
    projectSession.producerNotes,
  ].map(normalizeV42Text).join(" ");

  if (context.includes("hip hop") || context.includes("hip-hop") || context.includes("trap") || context.includes("rap")) return "Hip-Hop / Rap";
  if (context.includes("r&b") || context.includes("rnb") || context.includes("soul")) return "R&B / Soul";
  if (context.includes("edm") || context.includes("dubstep") || context.includes("dance") || context.includes("electronic")) return "Electronic / EDM";
  if (context.includes("rock") || context.includes("guitar") || context.includes("band")) return "Rock / Guitar-led";
  if (context.includes("cinematic") || context.includes("score") || context.includes("film")) return "Cinematic / Score";
  if (context.includes("lofi") || context.includes("lo-fi") || context.includes("ambient")) return "Lo-Fi / Ambient";
  if (context.includes("pop")) return "Pop";
  return "General music";
}

export function detectV42ReportPath(projectSession = {}, reviewMode = "draft") {
  const context = [
    projectSession.projectName,
    projectSession.trackType,
    projectSession.clientGoal,
    projectSession.mainConcern,
    projectSession.producerNotes,
  ].map(normalizeV42Text).join(" ");

  if (reviewMode === "compare") return "Before / After Humanization Report";
  if (context.includes("vocal") || context.includes("voice") || context.includes("singer") || context.includes("lyrics")) return "Vocal Humanization Report";
  if (context.includes("instrumental") || context.includes("beat") || context.includes("score") || context.includes("loop")) return "Instrumental Humanization Report";
  return "General AI Draft Humanization Report";
}

export function buildV42SuggestedEditOrder(analysis) {
  if (analysis?.status === "Silent recording") {
    return [
      "The decoded recording is silent. Check the source file and export settings.",
      "Reconnect valid audio and repeat the technical review.",
      "Withhold musical assessment and delivery preparation until recording integrity is resolved.",
    ];
  }

  if (!analysis || analysis.status !== "Ready") {
    return [
      "Upload and analyze the required recording before interpreting technical indicators.",
      "Confirm the project type and main concern in Project Intake.",
      "Prepare client wording after reviewing the available evidence and confirming the listening findings.",
    ];
  }

  const moves = [];

  if (analysis.clippingRisk === "Medium" || analysis.clippingRisk === "High") {
    moves.push("Investigate headroom and estimated clipping risk first. Confirm audible distortion and source integrity before deciding on corrections.");
  }

  if (analysis.brightness === "Bright / Potentially Harsh") {
    moves.push("Listen for possible excessive brightness or harshness before deciding whether tonal correction is appropriate.");
  }

  if (analysis.textureStability === "Unstable / Busy") {
    moves.push("Investigate the texture indicator by listening. Revise texture movement only if an audible issue is confirmed.");
  }

  if (analysis.dynamics === "Compressed") {
    moves.push("Review the dynamics indicator through listening. Adjust movement or contrast only if appropriate to the musical intent.");
  }

  moves.push("Listen to section transitions and evaluate whether arrangement variation is needed.");
  moves.push("Prepare a draft revision note and obtain producer approval before sharing.");

  return moves.slice(0, 5);
}

export function estimateV42RevisionDifficulty(analysis) {
  const limitation =
    "Actual revision difficulty, effort and delivery readiness require producer assessment.";

  if (analysis?.status === "Silent recording") {
    return {
      label: "Recording integrity issue",
      note: `The decoded recording is silent. Check the source file before assessing revision difficulty. ${limitation}`,
    };
  }

  if (!analysis || analysis.status !== "Ready") {
    return {
      label: "Waiting for analysis",
      note: `Technical review priority is not available. ${limitation}`,
    };
  }

  const priorityScore = getHumanizationPriorityScore(analysis);

  if (priorityScore >= 75) {
    return {
      label: "High technical review priority",
      note: `The signal-based heuristic identifies a higher review priority. ${limitation}`,
    };
  }

  if (priorityScore >= 45) {
    return {
      label: "Moderate technical review priority",
      note: `Review the flagged technical indicators through listening. ${limitation}`,
    };
  }

  return {
    label: "Lower technical review priority",
    note: `Fewer technical review flags do not establish musical quality or delivery approval. ${limitation}`,
  };
}

export function buildV42ToneOptions(reportPath) {
  return [
    {
      label: "Professional",
      use: `Best for formal client updates connected to a ${reportPath.toLowerCase()}.`,
    },
    {
      label: "Encouraging",
      use: "Best for constructive discussion of the available evidence and possible next steps.",
    },
    {
      label: "Direct",
      use: "Best when the revision needs clear technical priorities without over-explaining.",
    },
  ];
}

export function buildV42ReportContext(projectSession = defaultProjectSession, reviewMode = "draft", analysis = null) {
  const reportPath = detectV42ReportPath(projectSession, reviewMode);
  const genreFocus = detectV42GenreFocus(projectSession);
  const difficulty = estimateV42RevisionDifficulty(analysis);
  const suggestedEditOrder = buildV42SuggestedEditOrder(analysis);
  const priorityScore = analysis && analysis.status === "Ready" ? getHumanizationPriorityScore(analysis) : null;

  return {
    version: "v4.2",
    feature: "Smarter Humanization Report Router",
    reportPath,
    genreFocus,
    difficulty,
    suggestedEditOrder,
    toneOptions: buildV42ToneOptions(reportPath),
    priorityScore,
    clientSummaryFocus: suggestedEditOrder[suggestedEditOrder.length - 1],
  };
}

export function buildV42SmarterReportText(projectSession = defaultProjectSession, reviewMode = "draft", analysis = null) {
  const newline = String.fromCharCode(10);
  const context = buildV42ReportContext(projectSession, reviewMode, analysis);

  return [
    "SOULFRAME V4.2 SMARTER HUMANIZATION REPORT ROUTER",
    "",
    `Version: ${context.version}`,
    `Report path: ${context.reportPath}`,
    `Genre focus: ${context.genreFocus}`,
    `Technical review priority: ${context.difficulty.label}`, context.difficulty.note,
    `Humanization review priority (heuristic): ${context.priorityScore === null ? "Waiting" : `${context.priorityScore}/100`}`,
    "",
    "SUGGESTED EDIT ORDER",
    ...context.suggestedEditOrder.map((item, index) => `${index + 1}. ${item}`),
    "",
    "CLIENT TONE OPTIONS",
    ...context.toneOptions.map((item) => `- ${item.label}: ${item.use}`),
  ].join(newline);
}

export function buildV42GenreRecommendationProfile(genreFocus = "General music", reportPath = "General AI Draft Humanization Report", analysis = null) {
  const normalizedGenre = normalizeV42Text(genreFocus);
  const normalizedPath = normalizeV42Text(reportPath);
  const isReady = analysis && analysis.status === "Ready";

  const shared = {
    emotionalTarget: "Evaluate whether the production supports the intended musical expression and listener experience.",
    guidanceNote: "These are suggested listening objectives, not detected musical defects or evidence of AI origin. Producer listening and approval are required before client delivery.",
    priority: isReady ? getHumanizationPriorityLabel(getHumanizationPriorityScore(analysis)) : "Waiting for analysis",
  };

  if (normalizedPath.includes("vocal")) {
    return {
      title: "Vocal Humanization Focus",
      listeningLens: "Lead emotion, vocal texture, breath, phrasing, and how naturally the vocal sits in the track.",
      musicalMoves: [
        "Check whether the vocal feels emotionally present rather than pasted on top of the beat.",
        "Listen for excessive sibilance, metallic air or brittle vocal edges. Apply correction only if an audible issue is confirmed.",
        "Consider subtle automation if listening identifies phrases that need additional support.",
      ],
      clientAngle: "Frame the revision around improving emotional delivery, vocal realism, and listener connection.",
      ...shared,
    };
  }

  if (normalizedPath.includes("instrumental")) {
    return {
      title: "Instrumental Humanization Focus",
      listeningLens: "Arrangement movement, groove variation, texture depth, and whether the instrumental feels looped or performed.",
      musicalMoves: [
        "Look for repeated patterns that need small human variations across sections.",
        "Evaluate transitions and consider arrangement changes where they support the intended musical flow.",
        "Use texture cleanup only after the groove and section movement feel intentional.",
      ],
      clientAngle: "Frame the revision around making the instrumental feel more arranged, dynamic, and emotionally directed.",
      ...shared,
    };
  }

  if (normalizedPath.includes("before / after")) {
    return {
      title: "Before / After Humanization Focus",
      listeningLens: "Compare emotion, clarity and movement through producer listening. Assess delivery readiness separately.",
      musicalMoves: [
        "Compare any producer-confirmed texture concerns in the original against the revised recording.",
        "Check whether the edit improved feel without over-processing the track.",
        "Use the report to explain what changed in simple client-safe language.",
      ],
      clientAngle: "Describe confirmed changes between recordings without presuming musical improvement.",
      ...shared,
    };
  }

  if (normalizedGenre.includes("hip-hop") || normalizedGenre.includes("rap")) {
    return {
      title: "Hip-Hop / Rap Focus",
      listeningLens: "Drum weight, vocal pocket, low-end confidence, space around the lead, and whether the beat feels alive.",
      musicalMoves: [
        "Prioritize the pocket between drums, bass, and vocal before polishing decorative textures.",
        "Keep the low end controlled but not over-cleaned, because weight is part of the emotional impact.",
        "Listen for distracting high-frequency texture. Apply correction if appropriate without inferring AI origin.",
      ],
      clientAngle: "Frame the revision around stronger pocket, cleaner impact, and more natural energy.",
      ...shared,
    };
  }

  if (normalizedGenre.includes("r&b") || normalizedGenre.includes("soul")) {
    return {
      title: "R&B / Soul Focus",
      listeningLens: "Warmth, vocal intimacy, groove softness, chord movement, and emotional smoothness.",
      musicalMoves: [
        "Protect warmth and intimacy before chasing brightness.",
        "Evaluate the top-end character of the vocal and keys. Consider tonal correction if listening confirms a concern.",
        "Use subtle dynamic movement so the track breathes instead of feeling grid-locked.",
      ],
      clientAngle: "Frame the revision around warmth, emotion, and a more natural human feel.",
      ...shared,
    };
  }

  if (normalizedGenre.includes("electronic") || normalizedGenre.includes("edm")) {
    return {
      title: "Electronic / EDM Focus",
      listeningLens: "Impact, controlled brightness, drop energy, transition design, and synthetic texture that still feels intentional.",
      musicalMoves: [
        "Keep bright energy exciting without letting harshness become fatiguing.",
        "Evaluate whether transitions, risers and drops support the intended energy and arrangement.",
        "Review low-end impact, brightness and texture movement in the context of the intended electronic production.",
      ],
      clientAngle: "Frame the revision around energy, impact, and cleaner controlled intensity.",
      ...shared,
    };
  }

  if (normalizedGenre.includes("rock") || normalizedGenre.includes("guitar")) {
    return {
      title: "Rock / Guitar-led Focus",
      listeningLens: "Performance feel, guitar realism, drum movement, section energy, and believable dynamics.",
      musicalMoves: [
        "Preserve expressive performance details where they support the intended musical character.",
        "Check guitar tails, transitions, and drum fills for natural movement.",
        "Avoid over-polishing if the genre needs grit, body, and human edge.",
      ],
      clientAngle: "Frame the revision around performance realism, energy, and natural dynamics.",
      ...shared,
    };
  }

  if (normalizedGenre.includes("cinematic") || normalizedGenre.includes("score")) {
    return {
      title: "Cinematic / Score Focus",
      listeningLens: "Emotional arc, space, build, contrast, and whether sections support the intended scene or mood.",
      musicalMoves: [
        "Shape dynamics around emotional storytelling before detailed mix polish.",
        "Check whether swells, impacts, and transitions feel placed with intention.",
        "Consider texture correction only where listening confirms that it distracts from the intended scene or mood.",
      ],
      clientAngle: "Frame the revision around emotional arc, scene support, and controlled atmosphere.",
      ...shared,
    };
  }

  return {
    title: "General Music Focus",
    listeningLens: "Overall emotion, clarity, movement, texture realism, and whether the track feels intentionally produced.",
    musicalMoves: [
      "Identify the most important listening concern, if any, before deciding on revisions.",
      "Balance technical cleanup with musical feel instead of treating the report like a checklist.",
      "Use the final client note to explain the next pass in simple language.",
    ],
    clientAngle: "Discuss the intended musical direction and any producer-confirmed revision needs.",
    ...shared,
  };
}

export function buildV42GenreRecommendationText(projectSession = defaultProjectSession, reviewMode = "draft", analysis = null) {
  const newline = String.fromCharCode(10);
  const context = buildV42ReportContext(projectSession, reviewMode, analysis);
  const profile = buildV42GenreRecommendationProfile(context.genreFocus, context.reportPath, analysis);

  return [
    "SOULFRAME V4.2 GENRE-AWARE RECOMMENDATION LAYER",
    "",
    `Report path: ${context.reportPath}`,
    `Genre focus: ${context.genreFocus}`,
    `Recommendation profile: ${profile.title}`,
    `Priority: ${profile.priority}`,
    "",
    "LISTENING LENS",
    profile.listeningLens,
    "",
    "MUSICAL MOVES",
    ...profile.musicalMoves.map((move, index) => `${index + 1}. ${move}`),
    "",
    "CLIENT ANGLE",
    profile.clientAngle,
    "",
    profile.guidanceNote,
  ].join(newline);
}

export function buildV42PathSpecificReportSections(reportPath = "General AI Draft Humanization Report", genreFocus = "General music", analysis = null) {
  const normalizedPath = normalizeV42Text(reportPath);
  const isReady = analysis && analysis.status === "Ready";
  const priorityLabel = isReady ? getHumanizationPriorityLabel(getHumanizationPriorityScore(analysis)) : "Waiting for analysis";
  const artifactSentence = isReady ? buildArtifactClueSentence(analysis) : "SoulFrame is waiting for active analysis before writing path-specific artifact guidance.";

  if (normalizedPath.includes("vocal")) {
    return [
      {
        title: "Vocal Realism",
        purpose: "Check whether the vocal feels emotionally present, believable, and connected to the track.",
        reportFocus: "Document producer-confirmed observations about vocal tone, phrase support, breath, sibilance and mix placement.",
      },
      {
        title: "Emotional Delivery",
        purpose: "Evaluate expression and emotional delivery through listening without treating subjective impressions as proof of AI origin.",
        reportFocus: "Discuss possible revisions to intimacy, expression and dynamic movement when listening confirms they are appropriate.",
      },
      {
        title: "Technical Risk",
        purpose: priorityLabel,
        reportFocus: artifactSentence,
      },
    ];
  }

  if (normalizedPath.includes("instrumental")) {
    return [
      {
        title: "Arrangement Movement",
        purpose: "Evaluate section development, repetition and musical variation through listening.",
        reportFocus: "Mention intro, verse, hook, breakdown, transitions, fills, automation, and musical variation.",
      },
      {
        title: "Texture Depth",
        purpose: "Judge whether the instrumental has enough depth, contrast, and believable production intention.",
        reportFocus: "Explain how the next pass should shape groove, space, warmth, energy, and section contrast.",
      },
      {
        title: "Technical Risk",
        purpose: priorityLabel,
        reportFocus: artifactSentence,
      },
    ];
  }

  if (normalizedPath.includes("before / after")) {
    return [
      {
        title: "Producer Listening Comparison",
        purpose: "Compare both recordings through listening without assuming improvement.",
        reportFocus: "Document producer-confirmed changes in feel, texture, clarity and movement. Assess delivery readiness separately.",
      },
      {
        title: "Remaining Gap",
        purpose: "Identify any remaining concerns confirmed through producer listening.",
        reportFocus: "Explain whether the next pass should focus on polish, emotional movement, harshness control, or arrangement clarity.",
      },
      {
        title: "Client Explanation",
        purpose: priorityLabel,
        reportFocus: "Describe confirmed changes in clear client wording without overstating their musical benefit.",
      },
    ];
  }

  return [
    {
      title: "Overall Human Feel",
      purpose: "Check whether the draft feels intentional, emotional, and trustworthy.",
      reportFocus: `Use the ${genreFocus} context to guide listening and identify any confirmed revision opportunity.`,
    },
    {
      title: "Main Revision Direction",
      purpose: "Use technical indicators and listening findings to decide whether a revision is needed.",
      reportFocus: "Explain the most relevant confirmed findings and proposed next steps without inventing a required correction.",
    },
    {
      title: "Technical Risk",
      purpose: priorityLabel,
      reportFocus: artifactSentence,
    },
  ];
}

export function buildV42PathSpecificReportText(projectSession = defaultProjectSession, reviewMode = "draft", analysis = null) {
  const newline = String.fromCharCode(10);
  const context = buildV42ReportContext(projectSession, reviewMode, analysis);
  const sections = buildV42PathSpecificReportSections(context.reportPath, context.genreFocus, analysis);

  return [
    "SOULFRAME V4.2 PATH-SPECIFIC REPORT BUILDER",
    "",
    "Suggested listening objectives, not detected musical defects. Producer listening and approval are required before client delivery.",
    "",
    `Report path: ${context.reportPath}`,
    `Genre focus: ${context.genreFocus}`,
    "",
    "REPORT SECTIONS",
    ...sections.flatMap((section, index) => [
      `${index + 1}. ${section.title}`,
      `Purpose: ${section.purpose}`,
      `Report focus: ${section.reportFocus}`,
      "",
    ]),
  ].join(newline);
}

export function buildV42ClientToneDrafts(
  projectSession = defaultProjectSession,
  reviewMode = "draft",
  analysis = null,
  comparisonAnalyses = null
) {
  const context = buildV42ReportContext(
    projectSession,
    reviewMode,
    analysis
  );

  const integrity = getReportEvidenceContext({
    projectSession,
    reviewMode,
    draftAudioAnalysis: reviewMode === "compare"
      ? comparisonAnalyses?.draft
      : analysis,
    humanizedAudioAnalysis: comparisonAnalyses?.revised,
  });

  if (
    integrity.recordingIntegrityBlocked ||
    analysis?.status === "Silent recording"
  ) {
    const note = integrity.recordingIntegrityNote ||
      "The supplied decoded recording is silent. Check the source file and export settings before continuing.";

    const draft = `${note} Musical assessment and delivery preparation are withheld. Producer listening review and approval are required before sharing.`;

    return [
      {
        tone: "Professional",
        bestFor: "Formal recording integrity updates.",
        draft,
      },
      {
        tone: "Encouraging",
        bestFor: "Constructive recording integrity updates.",
        draft,
      },
      {
        tone: "Direct",
        bestFor: "Concise recording integrity updates.",
        draft,
      },
    ];
  }

  const ready = analysis?.status === "Ready";

  const comparisonComplete =
    reviewMode === "compare" &&
    getReportEvidenceContext({
      reviewMode,
      draftAudioAnalysis: comparisonAnalyses?.draft,
      humanizedAudioAnalysis: comparisonAnalyses?.revised,
    }).analysisComplete;

  const evidenceStatus = !ready
    ? "Technical analysis is pending."
    : reviewMode === "compare"
      ? comparisonComplete
        ? "Both recordings have completed technical analysis."
        : "Technical analysis is available for a recording, but comparison completion is not established here."
      : "Technical analysis of the supplied recording is available.";

  const priority = ready && context.priorityScore !== null
    ? `The humanization review priority is ${context.priorityScore}/100, a signal-based heuristic.`
    : "No completed technical review priority is available.";

  const nextMove =
    context.suggestedEditOrder[0] ||
    "Complete the required technical analysis.";

  const approval =
    "Technical indicators do not establish musical improvement. Producer listening and approval are required before sharing.";

  return [
    {
      tone: "Professional",
      bestFor: "Formal draft client updates and project records.",
      draft: `SoulFrame report draft. ${evidenceStatus} ${priority} Proposed review step: ${nextMove} ${approval}`,
    },
    {
      tone: "Encouraging",
      bestFor: "Constructive discussion of possible next steps.",
      draft: `We can use the available evidence to guide the next review. ${evidenceStatus} The proposed next step is to confirm the listening findings and agree on any necessary revisions. ${approval}`,
    },
    {
      tone: "Direct",
      bestFor: "Concise draft notes about technical review priorities.",
      draft: `${evidenceStatus} ${priority} Next step: ${nextMove} ${approval}`,
    },
  ];
}

export function buildV42ClientToneDraftText(projectSession = defaultProjectSession, reviewMode = "draft", analysis = null) {
  const newline = String.fromCharCode(10);
  const context = buildV42ReportContext(projectSession, reviewMode, analysis);
  const drafts = buildV42ClientToneDrafts(projectSession, reviewMode, analysis);

  return [
    "SOULFRAME V4.2 CLIENT TONE DRAFT LAYER",
    "",
    `Report path: ${context.reportPath}`,
    `Genre focus: ${context.genreFocus}`,
    "",
    "TONE DRAFTS",
    ...drafts.flatMap((item) => [
      `${item.tone}`,
      `Best for: ${item.bestFor}`,
      item.draft,
      "",
    ]),
  ].join(newline);
}

export function buildV42BeforeAfterExplanation(draftAnalysis = null, humanizedAnalysis = null) {
  const evidenceContext = getReportEvidenceContext({
    reviewMode: "compare",
    draftAudioAnalysis: draftAnalysis,
    humanizedAudioAnalysis: humanizedAnalysis,
  });

  const draftReady = evidenceContext.draftAnalysisReady;
  const humanizedReady = evidenceContext.revisedAnalysisReady;

  const approvalNote =
    "Musical improvement still requires producer confirmation by ear. Producer approval is required before client delivery.";

  if (evidenceContext.recordingIntegrityBlocked) {
    const note = evidenceContext.recordingIntegrityNote;

    return {
      mode: "Recording integrity review",
      headline: "Before / After comparison withheld.",
      improvementLabel: "Comparison withheld",
      priorityChange: "Not assessed",
      mainExplanation: note,
      producerFocus: [
        note,
        "Reconnect valid recordings and repeat the technical review.",
        "Obtain producer listening review and approval before client delivery.",
      ],
      clientSafeLine: `${note} Comparison is withheld. ${approvalNote}`,
    };
  }

  if (!draftReady && !humanizedReady) {
    return {
      mode: "Waiting for comparison",
      headline: "Technical analysis of both recordings is required before comparison.",
      improvementLabel: "Waiting",
      priorityChange: "Not available yet",
      mainExplanation: "No technical comparison is available.",
      producerFocus: [
        "Upload and analyze the original recording.",
        "Upload and analyze the revised recording.",
        "Compare both recordings by listening before drawing musical conclusions.",
      ],
      clientSafeLine: `Technical comparison is pending. ${approvalNote}`,
    };
  }

  if (draftReady && !humanizedReady) {
    const draftScore = getHumanizationPriorityScore(draftAnalysis);

    return {
      mode: "Draft-only explanation",
      headline: "Original technical analysis is available; revised analysis is pending.",
      improvementLabel: "Comparison incomplete",
      priorityChange: `Original draft humanization priority: ${draftScore}/100 (heuristic)`,
      mainExplanation: "The original recording can be reviewed technically, but no before/after conclusion is available.",
      producerFocus: [
        "Complete technical analysis of the revised recording.",
        "Confirm original technical indicators through listening.",
        "Compare both recordings before deciding on revisions.",
      ],
      clientSafeLine: `Technical analysis of the original recording is available. Comparison requires the revised recording. ${approvalNote}`,
    };
  }

  if (!draftReady && humanizedReady) {
    const humanizedScore = getHumanizationPriorityScore(humanizedAnalysis);

    return {
      mode: "Humanized-only explanation",
      headline: "Revised technical analysis is available; original analysis is pending.",
      improvementLabel: "Comparison incomplete",
      priorityChange: `Humanized edit humanization priority: ${humanizedScore}/100 (heuristic)`,
      mainExplanation: "The revised recording can be reviewed technically, but changes from the original cannot yet be established.",
      producerFocus: [
        "Complete technical analysis of the original recording.",
        "Review revised technical indicators through listening.",
        "Compare both recordings before deciding on further revisions.",
      ],
      clientSafeLine: `Technical analysis of the revised recording is available. Comparison requires the original recording. ${approvalNote}`,
    };
  }

  const draftScore = getHumanizationPriorityScore(draftAnalysis);
  const humanizedScore = getHumanizationPriorityScore(humanizedAnalysis);

  const direction = humanizedScore < draftScore
    ? "Lower review priority"
    : humanizedScore > draftScore
      ? "Higher review priority"
      : "Unchanged review priority";

  const indicatorChanges = [];

  if (draftAnalysis.brightness !== humanizedAnalysis.brightness) {
    indicatorChanges.push(
      "Brightness indicator changed. Confirm the suitability of the tonal balance by listening."
    );
  }

  if (draftAnalysis.textureStability !== humanizedAnalysis.textureStability) {
    indicatorChanges.push(
      "Texture indicator changed. This does not establish AI origin, arrangement quality or musical authenticity."
    );
  }

  if (draftAnalysis.dynamics !== humanizedAnalysis.dynamics) {
    indicatorChanges.push(
      "Dynamics indicator changed. Wider or narrower dynamics are not inherently better."
    );
  }

  if (draftAnalysis.clippingRisk !== humanizedAnalysis.clippingRisk) {
    const risks = ["Low", "Medium", "High"];
    const originalRisk = risks.indexOf(draftAnalysis.clippingRisk);
    const revisedRisk = risks.indexOf(humanizedAnalysis.clippingRisk);

    if (originalRisk < 0 || revisedRisk < 0) {
      indicatorChanges.push(
        "Clipping risk comparison is unavailable because an indicator is unknown."
      );
    } else {
      indicatorChanges.push(
        `${revisedRisk < originalRisk ? "Lower" : "Higher"} estimated clipping risk in the revised recording. Confirm source integrity and audible distortion separately.`
      );
    }
  }

  if (!indicatorChanges.length) {
    indicatorChanges.push(
      "No change was identified in the compared categorical indicators. This does not establish that the recordings sound identical."
    );
  }

  const priorityChange =
    `Original: ${draftScore}/100 → Humanized: ${humanizedScore}/100 (heuristic)`;

  return {
    mode: "Before / After explanation",
    headline: `${direction} in the signal-based review heuristic.`,
    improvementLabel: direction,
    priorityChange,
    mainExplanation: `${indicatorChanges[0]} Technical indicators do not establish musical improvement.`,
    producerFocus: [
      ...indicatorChanges,
      "Confirm the actual listening outcome and any remaining revision priorities.",
      "Review and approve the client-facing report before delivery.",
    ],
    clientSafeLine: `${direction}. ${priorityChange}. These scores are signal-based heuristics, not musical quality assessments. ${approvalNote}`,
  };
}

export function buildV42BeforeAfterExplanationText(draftAnalysis = null, humanizedAnalysis = null) {
  const newline = String.fromCharCode(10);
  const explanation = buildV42BeforeAfterExplanation(draftAnalysis, humanizedAnalysis);

  return [
    "SOULFRAME V4.2 BEFORE/AFTER EXPLANATION LAYER",
    "",
    `Mode: ${explanation.mode}`,
    `Result: ${explanation.improvementLabel}`,
    `Priority change: ${explanation.priorityChange}`,
    "",
    "HEADLINE",
    explanation.headline,
    "",
    "MAIN EXPLANATION",
    explanation.mainExplanation,
    "",
    "PRODUCER FOCUS",
    ...explanation.producerFocus.map((item, index) => `${index + 1}. ${item}`),
    "",
    "CLIENT-SAFE LINE",
    explanation.clientSafeLine,
  ].join(newline);
}

export function buildV42SmartReportComposer(projectSession = defaultProjectSession, reviewMode = "draft", draftAnalysis = null, humanizedAnalysis = null) {
  const activeAnalysis = reviewMode === "compare" ? humanizedAnalysis || draftAnalysis : draftAnalysis;
  const context = buildV42ReportContext(projectSession, reviewMode, activeAnalysis);
  const integrity = getReportEvidenceContext({
    projectSession,
    reviewMode,
    draftAudioAnalysis: draftAnalysis,
    humanizedAudioAnalysis: humanizedAnalysis,
  });

  if (integrity.recordingIntegrityBlocked) {
    const note = integrity.recordingIntegrityNote;
    const approval = "Producer listening review and approval are required before client delivery.";

    return {
      version: "v4.2",
      feature: "Smart Report Composer",
      reportTitle: `${context.reportPath} — ${context.genreFocus}`,
      reportPath: context.reportPath,
      genreFocus: context.genreFocus,
      confidenceLine: "Overall humanization review priority is not assessed.",
      executiveSummary: `${note} Musical assessment and delivery preparation are withheld.`,
      producerPlan: [
        note,
        "Reconnect valid recordings and repeat the required technical review.",
        approval,
      ],
      reportSections: [
        {
          title: "Recording Integrity",
          purpose: "Resolve the silent recording before musical assessment.",
          reportFocus: note,
        },
      ],
      clientReadySummary: `${note} Musical assessment and delivery preparation are withheld. ${approval}`,
      beforeAfterLine: reviewMode === "compare"
        ? `Comparison withheld. ${note}`
        : "Before/after comparison is not required for draft review.",
      exportReadiness: [
        "Recording integrity issue",
        "Technical review must be repeated after restoring valid audio",
        "Delivery preparation withheld",
        approval,
      ],
    };
  }

  const genreProfile = buildV42GenreRecommendationProfile(context.genreFocus, context.reportPath, activeAnalysis);
  const reportSections = buildV42PathSpecificReportSections(context.reportPath, context.genreFocus, activeAnalysis);
  const analysisComplete = getReportEvidenceContext({
    projectSession,
    reviewMode,
    draftAudioAnalysis: draftAnalysis,
    humanizedAudioAnalysis: humanizedAnalysis,
  }).analysisComplete;

  const toneDrafts = buildV42ClientToneDrafts(
    projectSession,
    reviewMode,
    activeAnalysis,
    { draft: draftAnalysis, revised: humanizedAnalysis }
  );
  const beforeAfter = buildV42BeforeAfterExplanation(draftAnalysis, humanizedAnalysis);
  const selectedTone = toneDrafts.find((item) => item.tone === "Professional") || toneDrafts[0];

  const reportTitle = `${context.reportPath} — ${context.genreFocus}`;
  const confidenceLine = context.priorityScore === null
    ? "No completed signal-based review priority is available."
    : `Humanization review priority is ${context.priorityScore}/100 (heuristic). Actual revision difficulty requires producer assessment.`;

  return {
    version: "v4.2",
    feature: "Smart Report Composer",
    reportTitle,
    reportPath: context.reportPath,
    genreFocus: context.genreFocus,
    confidenceLine,
    executiveSummary: `${genreProfile.title}: ${genreProfile.listeningLens}`,
    producerPlan: context.suggestedEditOrder.slice(0, 4),
    reportSections,
    clientReadySummary: selectedTone.draft,
    beforeAfterLine: reviewMode === "compare" ? beforeAfter.clientSafeLine : "Before/after comparison is not required for draft review.",
    exportReadiness: [
      analysisComplete ? "Required technical analysis complete" : "Waiting for required technical analysis",
      context.reportPath ? "Report path selected" : "Report path waiting",
      context.genreFocus ? "Genre focus selected" : "Genre focus waiting",
      reportSections.length >= 3 ? "Path-specific sections ready" : "Report sections incomplete",
      selectedTone?.draft ? "Client wording draft available for producer review" : "Client tone draft waiting",
    ],
  };
}

export function buildV42SmartReportComposerText(projectSession = defaultProjectSession, reviewMode = "draft", draftAnalysis = null, humanizedAnalysis = null) {
  const newline = String.fromCharCode(10);
  const report = buildV42SmartReportComposer(projectSession, reviewMode, draftAnalysis, humanizedAnalysis);

  return [
    "SOULFRAME V4.2 SMART REPORT COMPOSER",
    "",
    `Title: ${report.reportTitle}`,
    `Version: ${report.version}`,
    `Path: ${report.reportPath}`,
    `Genre: ${report.genreFocus}`,
    "",
    "EXECUTIVE SUMMARY",
    report.executiveSummary,
    "",
    "TECHNICAL REVIEW GUIDANCE",
    report.confidenceLine,
    "",
    "PRODUCER PLAN",
    ...report.producerPlan.map((item, index) => `${index + 1}. ${item}`),
    "",
    "CLIENT SUMMARY DRAFT",
    report.clientReadySummary,
    "",
    "BEFORE/AFTER LINE",
    report.beforeAfterLine,
    "",
    "EXPORT READINESS",
    ...report.exportReadiness.map((item) => `- ${item}`),
  ].join(newline);
}

export function buildV42ReportQualityGate(projectSession = defaultProjectSession, reviewMode = "draft", draftAnalysis = null, humanizedAnalysis = null) {
  const activeAnalysis = reviewMode === "compare" ? humanizedAnalysis || draftAnalysis : draftAnalysis;
  const composedReport = buildV42SmartReportComposer(projectSession, reviewMode, draftAnalysis, humanizedAnalysis);
  const evidenceContext = getReportEvidenceContext({
    projectSession,
    reviewMode,
    draftAudioAnalysis: draftAnalysis,
    humanizedAudioAnalysis: humanizedAnalysis,
  });

  const draftReady = evidenceContext.draftAnalysisReady;
  const revisedReady = evidenceContext.revisedAnalysisReady;

  const analysisAvailable = draftReady || revisedReady;

  const analysisComplete = evidenceContext.analysisComplete;
  const context = buildV42ReportContext(projectSession, reviewMode, activeAnalysis);

  const checks = [
    {
      label: "Analysis available",
      passed: analysisAvailable,
      guidance: evidenceContext.recordingIntegrityBlocked
        ? evidenceContext.recordingIntegrityNote
        : "Complete technical analysis of the required recordings. Demo content is not production evidence.",
    },
    {
      label: "Report path selected",
      passed: !!context.reportPath && context.reportPath !== "General AI Draft Humanization Report",
      guidance: "Add clearer project intake details if the report path is still too general.",
    },
    {
      label: "Genre focus detected",
      passed: !!context.genreFocus && context.genreFocus !== "General music",
      guidance: "Add genre language in Project Intake if the report needs more musical context.",
    },
    {
      label: "Producer plan is focused",
      passed: composedReport.producerPlan.length >= 3,
      guidance: "The producer plan should include at least three usable revision priorities.",
    },
    {
      label: "Client summary draft available",
      passed: typeof composedReport.clientReadySummary === "string" && composedReport.clientReadySummary.trim().length > 120,
      guidance: "A generated summary is only a draft. Verify its accuracy and approve its wording before sharing.",
    },
    {
      label: "Before/after analysis complete or not required",
      passed: reviewMode !== "compare" || analysisComplete,
      guidance: evidenceContext.recordingIntegrityBlocked
        ? evidenceContext.recordingIntegrityNote
        : "For comparison reports, complete technical analysis of both recordings before interpreting changes.",
    },
  ];

  const passedCount = checks.filter((check) => check.passed).length;
  const score = Math.round((passedCount / checks.length) * 100);

  let label = "Needs setup";
  let recommendation =
    "Complete the missing report preparation steps.";

  if (evidenceContext.recordingIntegrityBlocked) {
    label = "Recording integrity issue";
    recommendation = `${evidenceContext.recordingIntegrityNote} Musical assessment and delivery preparation are withheld.`;
  } else if (!analysisAvailable) {
    label = "Awaiting analysis";
    recommendation =
      "Complete technical analysis before drawing conclusions about the recording.";
  } else if (!analysisComplete) {
    label = "Analysis incomplete";
    recommendation =
      "Complete technical analysis of both recordings before interpreting before/after changes.";
  } else if (score >= 85) {
    label = "Structured report draft";
    recommendation =
      "The report preparation checks indicate a well-structured draft. Verify the technical findings and listening outcomes.";
  } else if (score >= 60) {
    label = "Producer review required";
    recommendation =
      "Review the technical findings and improve the report structure before preparing client-facing material.";
  } else if (score >= 35) {
    label = "Draft report";
    recommendation =
      "Improve the intake details, evidence interpretation or report wording.";
  }

  recommendation +=
    " The preparation score is not a musical quality assessment or delivery approval. Producer listening and approval are required before client delivery.";

  return {
    version: "v4.2",
    feature: "Report Quality Gate",
    score,
    scoreType: "report-preparation",
    analysisAvailable,
    analysisComplete,
    recordingIntegrityBlocked: evidenceContext.recordingIntegrityBlocked,
    recordingIntegrityNote: evidenceContext.recordingIntegrityNote,
    producerApprovalRequired: true,
    label,
    recommendation,
    passedCount,
    totalChecks: checks.length,
    checks,
    missingItems: checks.filter((check) => !check.passed).map((check) => check.guidance),
  };
}

export function buildV42ReportQualityGateText(projectSession = defaultProjectSession, reviewMode = "draft", draftAnalysis = null, humanizedAnalysis = null) {
  const newline = String.fromCharCode(10);
  const gate = buildV42ReportQualityGate(projectSession, reviewMode, draftAnalysis, humanizedAnalysis);

  return [
    "SOULFRAME V4.2 REPORT QUALITY GATE",
    "",
    `Score: ${gate.score}/100 (report preparation checks only)`,
    `Status: ${gate.label}`,
    `Passed: ${gate.passedCount}/${gate.totalChecks}`,
    "",
    "RECOMMENDATION",
    gate.recommendation,
    "",
    "CHECKS",
    ...gate.checks.map((check) => `- ${check.passed ? "PASS" : "REVIEW"}: ${check.label}`),
    "",
    "MISSING / REVIEW ITEMS",
    ...(gate.missingItems.length ? gate.missingItems.map((item) => `- ${item}`) : ["- No major missing items detected."]),
  ].join(newline);
}

export function buildV42ReportOutputPack(projectSession = defaultProjectSession, reviewMode = "draft", draftAnalysis = null, humanizedAnalysis = null) {
  const composedReport = buildV42SmartReportComposer(projectSession, reviewMode, draftAnalysis, humanizedAnalysis);
  const qualityGate = buildV42ReportQualityGate(projectSession, reviewMode, draftAnalysis, humanizedAnalysis);
  const activeAnalysis = reviewMode === "compare" ? humanizedAnalysis || draftAnalysis : draftAnalysis;
  const context = buildV42ReportContext(projectSession, reviewMode, activeAnalysis);



  const producerBrief = [
    `Report: ${composedReport.reportTitle}`,
    composedReport.confidenceLine,
    "",
    "Producer plan:",
    ...composedReport.producerPlan.map((item, index) => `${index + 1}. ${item}`),
    "",
    `Quality gate: ${qualityGate.label} (${qualityGate.score}/100; preparation checks only)`,
    `Next action: ${qualityGate.recommendation}`,
  ].join(String.fromCharCode(10));

  const clientUpdate = composedReport.clientReadySummary;

  const revisionChecklist = [
    "Revision Checklist",
    ...(qualityGate.recordingIntegrityBlocked
      ? composedReport.producerPlan
      : context.suggestedEditOrder
    ).map((item, index) => `${index + 1}. ${item}`),
    "",
    "Before/After note:",
    composedReport.beforeAfterLine,
    "",
    "Quality checks:",
    ...qualityGate.checks.map((check) => `${check.passed ? "[x]" : "[ ]"} ${check.label}`),
  ].join(String.fromCharCode(10));

  return {
    version: "v4.2",
    feature: "Report Output Pack",
    producerBrief,
    clientUpdate,
    revisionChecklist,
    outputTypes: [
      {
        label: "Producer Brief",
        use: "Internal production direction before making the next edit.",
        content: producerBrief,
      },
      {
        label: "Client Update",
        use: "Client-safe message for explaining the next revision direction.",
        content: clientUpdate,
      },
      {
        label: "Revision Checklist",
        use: "Practical task list before final polish or delivery.",
        content: revisionChecklist,
      },
    ],
  };
}

export function buildV42ReportOutputPackText(projectSession = defaultProjectSession, reviewMode = "draft", draftAnalysis = null, humanizedAnalysis = null) {
  const newline = String.fromCharCode(10);
  const pack = buildV42ReportOutputPack(projectSession, reviewMode, draftAnalysis, humanizedAnalysis);

  return [
    "SOULFRAME V4.2 REPORT OUTPUT PACK",
    "",
    "PRODUCER BRIEF",
    pack.producerBrief,
    "",
    "CLIENT UPDATE",
    pack.clientUpdate,
    "",
    "REVISION CHECKLIST",
    pack.revisionChecklist,
  ].join(newline);
}

export function buildV42FinalReportHandoff(projectSession = defaultProjectSession, reviewMode = "draft", draftAnalysis = null, humanizedAnalysis = null) {
  const outputPack = buildV42ReportOutputPack(projectSession, reviewMode, draftAnalysis, humanizedAnalysis);
  const qualityGate = buildV42ReportQualityGate(projectSession, reviewMode, draftAnalysis, humanizedAnalysis);
  const composedReport = buildV42SmartReportComposer(projectSession, reviewMode, draftAnalysis, humanizedAnalysis);

  const handoffSteps = [
    {
      label: "Producer direction draft available",
      done: qualityGate.analysisComplete && qualityGate.score >= 60,
      note: qualityGate.analysisComplete && qualityGate.score >= 60
        ? "The report direction is clear enough for producer review."
        : "Tighten the intake, analysis, or report path before using this as the main direction.",
    },
    {
      label: "Client wording draft available",
      done: qualityGate.analysisComplete && typeof outputPack.clientUpdate === "string" && outputPack.clientUpdate.trim().length > 100,
      note: "Review and approve the generated client wording before sharing.",
    },
    {
      label: "Proposed revision tasks available",
      done: qualityGate.analysisComplete && composedReport.producerPlan.length >= 3,
      note: "The revision checklist should guide the next edit pass without overwhelming the workflow.",
    },
    {
      label: "Before/after evidence available or not required",
      done: reviewMode !== "compare" || qualityGate.analysisComplete,
      note: "Comparison requires both technical analyses. Musical conclusions require producer listening.",
    },
    {
      label: "Producer listening review and approval",
      done: false,
      note: "SoulFrame can structure the report, but the producer still makes the final judgement before sending.",
    },
  ];

  const readyCount = handoffSteps.filter((step) => step.done).length;
  const handoffScore = Math.round((readyCount / handoffSteps.length) * 100);

  let handoffStatus = "Needs producer review";
  let finalRecommendation = "Review the output pack carefully before using it in a client message.";

  if (qualityGate.recordingIntegrityBlocked) {
    handoffStatus = "Recording integrity issue";
    finalRecommendation = `${qualityGate.recordingIntegrityNote} Delivery preparation is withheld.`;
  } else if (!qualityGate.analysisAvailable) {
    handoffStatus = "Awaiting analysis";
    finalRecommendation = "Complete technical analysis of the required recordings.";
  } else if (!qualityGate.analysisComplete) {
    handoffStatus = "Analysis incomplete";
    finalRecommendation = "Complete both technical analyses before drawing comparison conclusions.";
  } else if (handoffScore >= 80 && qualityGate.score >= 80) {
    handoffStatus = "Structured handoff draft";
    finalRecommendation = "Review the technical evidence, verify listening outcomes and approve the report wording.";
  } else if (handoffScore >= 60) {
    handoffStatus = "Handoff draft needs review";
    finalRecommendation = "Improve the report structure, evidence interpretation and wording.";
  }

  finalRecommendation +=
    " The handoff score measures preparation checks only. Producer listening and approval are required before client delivery.";

  return {
    version: "v4.2",
    feature: "Final Report Handoff",
    handoffScore,
    scoreType: "handoff-preparation",
    analysisComplete: qualityGate.analysisComplete,
    producerApprovalRequired: true,
    handoffStatus,
    finalRecommendation,
    reportTitle: composedReport.reportTitle,
    qualityGateLabel: qualityGate.label,
    qualityGateScore: qualityGate.score,
    handoffSteps,
    finalOutputs: [
      "Producer Brief",
      "Client Update",
      "Revision Checklist",
    ],
  };
}

export function buildV42FinalReportHandoffText(projectSession = defaultProjectSession, reviewMode = "draft", draftAnalysis = null, humanizedAnalysis = null) {
  const newline = String.fromCharCode(10);
  const handoff = buildV42FinalReportHandoff(projectSession, reviewMode, draftAnalysis, humanizedAnalysis);

  return [
    "SOULFRAME V4.2 FINAL REPORT HANDOFF",
    "",
    `Report: ${handoff.reportTitle}`,
    `Handoff score: ${handoff.handoffScore}/100 (preparation checks only)`,
    `Status: ${handoff.handoffStatus}`,
    `Quality gate: ${handoff.qualityGateLabel} (${handoff.qualityGateScore}/100)`,
    "",
    "FINAL RECOMMENDATION",
    handoff.finalRecommendation,
    "",
    "HANDOFF STEPS",
    ...handoff.handoffSteps.map((step) => `- ${step.done ? "READY" : "REVIEW"}: ${step.label} — ${step.note}`),
    "",
    "FINAL OUTPUTS",
    ...handoff.finalOutputs.map((item) => `- ${item}`),
  ].join(newline);
}

export function buildV42ReportExportManifest(projectSession = defaultProjectSession, reviewMode = "draft", draftAnalysis = null, humanizedAnalysis = null) {
  const outputPack = buildV42ReportOutputPack(projectSession, reviewMode, draftAnalysis, humanizedAnalysis);
  const handoff = buildV42FinalReportHandoff(projectSession, reviewMode, draftAnalysis, humanizedAnalysis);
  const qualityGate = buildV42ReportQualityGate(projectSession, reviewMode, draftAnalysis, humanizedAnalysis);
  const composedReport = buildV42SmartReportComposer(projectSession, reviewMode, draftAnalysis, humanizedAnalysis);

  const safeProjectName = (projectSession.projectName || "SoulFrame Project").trim();
  const timestamp = new Date().toISOString();

  const manifestItems = [
    {
      fileLabel: "Producer Brief",
      suggestedFilename: `${safeProjectName.replace(/\s+/g, "_")}_producer_brief_v4_2.txt`,
      source: "V4.2 Report Output Pack",
      ready: qualityGate.analysisComplete && (outputPack.producerBrief.length > 120),
      purpose: "Internal production direction for the next humanization pass.",
    },
    {
      fileLabel: "Client Update",
      suggestedFilename: `${safeProjectName.replace(/\s+/g, "_")}_client_update_v4_2.txt`,
      source: "V4.2 Client Tone Drafts",
      ready: qualityGate.analysisComplete && (outputPack.clientUpdate.length > 100),
      purpose: "Draft client communication requiring producer listening review and approval.",
    },
    {
      fileLabel: "Revision Checklist",
      suggestedFilename: `${safeProjectName.replace(/\s+/g, "_")}_revision_checklist_v4_2.txt`,
      source: "V4.2 Suggested Edit Order",
      ready: qualityGate.analysisComplete && (outputPack.revisionChecklist.length > 100),
      purpose: "Practical task list before final polish or delivery.",
    },
    {
      fileLabel: "Full Smart Report",
      suggestedFilename: `${safeProjectName.replace(/\s+/g, "_")}_smart_report_v4_2.txt`,
      source: "V4.2 Smart Report Composer",
      ready: qualityGate.analysisComplete && (composedReport.exportReadiness.filter((item) => !item.toLowerCase().includes("waiting")).length >= 3),
      purpose: "Complete structured summary of the active SoulFrame report.",
    },
  ];

  const readyCount = manifestItems.filter((item) => item.ready).length;

  return {
    version: "v4.2",
    feature: "Report Export Manifest",
    projectName: safeProjectName,
    createdAt: timestamp,
    reportTitle: composedReport.reportTitle,
    qualityGate: `${qualityGate.label} (${qualityGate.score}/100)`,
    handoffStatus: `${handoff.handoffStatus} (${handoff.handoffScore}/100)`,
    readyCount,
    totalItems: manifestItems.length,
    manifestItems,
    analysisComplete: qualityGate.analysisComplete,
    readinessType: "draft-preparation",
    producerApprovalRequired: true,
    exportRecommendation: qualityGate.recordingIntegrityBlocked
      ? `${qualityGate.recordingIntegrityNote} Delivery preparation is withheld. Producer approval remains required.`
      : !qualityGate.analysisComplete
      ? "Technical analysis is incomplete. Available exports are working drafts, not completed assessments."
      : readyCount === manifestItems.length
        ? "All report output drafts satisfy the preparation checks. Producer listening and approval are required before client delivery."
        : "Some report drafts still need preparation or review. Producer listening and approval are required before client delivery.",
  };
}

export function buildV42ReportExportManifestText(projectSession = defaultProjectSession, reviewMode = "draft", draftAnalysis = null, humanizedAnalysis = null) {
  const newline = String.fromCharCode(10);
  const manifest = buildV42ReportExportManifest(projectSession, reviewMode, draftAnalysis, humanizedAnalysis);

  return [
    "SOULFRAME V4.2 REPORT EXPORT MANIFEST",
    "",
    `Project: ${manifest.projectName}`,
    `Report: ${manifest.reportTitle}`,
    `Created: ${manifest.createdAt}`,
    `Quality gate: ${manifest.qualityGate}`,
    `Handoff status: ${manifest.handoffStatus}`,
    `Prepared output drafts: ${manifest.readyCount}/${manifest.totalItems}`,
    "",
    "EXPORT RECOMMENDATION",
    manifest.exportRecommendation,
    "",
    "MANIFEST ITEMS",
    ...manifest.manifestItems.flatMap((item) => [
      `- ${item.ready ? "READY" : "REVIEW"}: ${item.fileLabel}`,
      `  Filename: ${item.suggestedFilename}`,
      `  Source: ${item.source}`,
      `  Purpose: ${item.purpose}`,
    ]),
  ].join(newline);
}

export function buildV42ReportControlCenter(projectSession = defaultProjectSession, reviewMode = "draft", draftAnalysis = null, humanizedAnalysis = null) {
  const activeAnalysis = reviewMode === "compare" ? humanizedAnalysis || draftAnalysis : draftAnalysis;
  const context = buildV42ReportContext(projectSession, reviewMode, activeAnalysis);
  const qualityGate = buildV42ReportQualityGate(projectSession, reviewMode, draftAnalysis, humanizedAnalysis);
  const handoff = buildV42FinalReportHandoff(projectSession, reviewMode, draftAnalysis, humanizedAnalysis);
  const manifest = buildV42ReportExportManifest(projectSession, reviewMode, draftAnalysis, humanizedAnalysis);
  const outputPack = buildV42ReportOutputPack(projectSession, reviewMode, draftAnalysis, humanizedAnalysis);

  let nextMove = "Complete technical analysis of the required recordings.";
  if (qualityGate.recordingIntegrityBlocked) {
    nextMove = `${qualityGate.recordingIntegrityNote} Repeat the technical review before musical revision planning.`;
  } else if (qualityGate.analysisAvailable && !qualityGate.analysisComplete) {
    nextMove = "Complete both technical analyses before interpreting comparison findings.";
  } else if (qualityGate.analysisComplete && qualityGate.score >= 85 && handoff.handoffScore >= 80) {
    nextMove = "Verify technical findings through producer listening, review the report draft and approve its wording.";
  } else if (qualityGate.analysisComplete && qualityGate.score >= 60) {
    nextMove = "Review the producer brief internally and refine the report draft.";
  } else if (qualityGate.analysisComplete) {
    nextMove = "Improve the project intake and evidence interpretation.";
  }

  nextMove +=
    " Producer listening and approval are required before client delivery.";

  const recommendedOutput = !qualityGate.analysisComplete
    ? "Revision Checklist"
    : qualityGate.score >= 80
      ? "Client Update"
      : qualityGate.score >= 60
        ? "Producer Brief"
        : "Revision Checklist";

  const controlCards = [
    {
      label: "Report Route",
      value: context.reportPath,
      note: `Genre focus: ${context.genreFocus}`,
    },
    {
      label: "Quality Gate",
      value: `${qualityGate.score}/100`,
      note: qualityGate.label,
    },
    {
      label: "Handoff",
      value: `${handoff.handoffScore}/100`,
      note: handoff.handoffStatus,
    },
    {
      label: "Prepared output drafts",
      value: `${manifest.readyCount}/${manifest.totalItems}`,
      note: manifest.exportRecommendation,
    },
  ];

  const warnings = [
    ...(qualityGate.recordingIntegrityBlocked
      ? [qualityGate.recordingIntegrityNote]
      : []),
    ...(qualityGate.missingItems || []),
    ...(manifest.manifestItems || []).filter((item) => !item.ready).map((item) => `${item.fileLabel} still needs review before export.`),
  ].slice(0, 4);

  return {
    version: "v4.2",
    feature: "Report Control Center",
    nextMove,
    recommendedOutput,
    reportPath: context.reportPath,
    genreFocus: context.genreFocus,
    controlCards,
    warnings,
    clientUpdatePreview: outputPack.clientUpdate,
    statusLabel: qualityGate.label, analysisComplete: qualityGate.analysisComplete, producerApprovalRequired: true,
  };
}

export function buildV42ReportControlCenterText(projectSession = defaultProjectSession, reviewMode = "draft", draftAnalysis = null, humanizedAnalysis = null) {
  const newline = String.fromCharCode(10);
  const center = buildV42ReportControlCenter(projectSession, reviewMode, draftAnalysis, humanizedAnalysis);

  return [
    "SOULFRAME V4.2 REPORT CONTROL CENTER",
    "",
    `Status: ${center.statusLabel}`,
    `Report path: ${center.reportPath}`,
    `Genre focus: ${center.genreFocus}`,
    `Recommended output: ${center.recommendedOutput}`,
    "",
    "NEXT MOVE",
    center.nextMove,
    "",
    "CONTROL CARDS",
    ...center.controlCards.map((card) => `- ${card.label}: ${card.value} — ${card.note}`),
    "",
    "WARNINGS",
    ...(center.warnings.length ? center.warnings.map((item) => `- ${item}`) : ["- No major warnings detected."]),
  ].join(newline);
}
