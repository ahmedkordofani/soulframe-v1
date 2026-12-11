import test from "node:test";
import assert from "node:assert/strict";

import {
  makeAudioFixture,
  sineSamples,
} from "./fixtures/v75AudioFixtures.mjs";

import {
  measureAudioBuffer,
} from "../src/analysis/audioMeasurements.js";

import {
  measureStereoBalance,
} from "../src/analysis/stereoBalance.js";

import {
  measureStereoCorrelation,
} from "../src/analysis/stereoCorrelation.js";

import {
  getDecodedSignalStatus,
  amplitudeToDb,
  getClippingRisk,
  getDynamicsLabel,
  getBrightnessLabel,
  getTextureStabilityLabel,
  getTechnicalReadinessScore,
  getHumanizationPriorityScore,
  getHumanizationPriorityNote,
  getAudioHealthRecommendation,
  buildArtifactClues,
  buildArtifactClueSentence,
  buildListeningFocusItems,
  buildHumanizationActionPlan,
  buildSectionReviewNotes,
  getTechnicalFormatNotes,
  buildAudioFactRows,
  buildAudioFactsSentence,
  getHumanizationDelta,
  buildBeforeAfterComparison,
  getBeforeAfterImprovementScore,
} from "../src/analysis/audioAnalysis.js";

import {
  getReportEvidenceContext,
} from "../src/report/reportEvidenceContext.js";

function analyze(channels) {
  const fixture = makeAudioFixture(channels);
  const measured = measureAudioBuffer(fixture);
  const silent = measured.peak === 0;

  return {
    ...measured,
    status: getDecodedSignalStatus(measured.peak),
    sampleRate: fixture.sampleRate,
    channels: fixture.numberOfChannels,
    peakDb: amplitudeToDb(measured.peak),
    averageEnergyDb: amplitudeToDb(measured.rms),
    clippingRisk: getClippingRisk(measured.peak),
    dynamics: silent
      ? "Not applicable"
      : getDynamicsLabel(measured.dynamicRange),
    brightness: silent
      ? "Not applicable"
      : getBrightnessLabel(measured.brightnessScore),
    textureStability: silent
      ? "Not applicable"
      : getTextureStabilityLabel(
          measured.textureMovement
        ),
    stereoBalance: measureStereoBalance(fixture),
    stereoCorrelation: measureStereoCorrelation(fixture),
  };
}

const zeros = new Float32Array(44100);
const silentMono = analyze([zeros]);
const silentStereo = analyze([zeros, zeros]);

const signal = sineSamples({ amplitude: 0.5 });
const ordinary = analyze([signal, signal]);

test("exact digital silence has a distinct analysis status", () => {
  for (const analysis of [silentMono, silentStereo]) {
    assert.equal(analysis.status, "Silent recording");
    assert.equal(analysis.peak, 0);
    assert.equal(analysis.rms, 0);
    assert.equal(analysis.dynamicRange, 0);
    assert.equal(analysis.textureMovement, 0);
  }
});

test("very quiet non-zero recordings are not classified as silence", () => {
  const quiet = sineSamples({ amplitude: 0.000001 });
  const analysis = analyze([quiet, quiet]);

  assert.ok(analysis.peak > 0);
  assert.equal(analysis.status, "Ready");
  assert.equal(getDecodedSignalStatus(Number.MIN_VALUE), "Ready");
});

test("one silent stereo channel is not whole-recording silence", () => {
  for (const channels of [
    [signal, zeros],
    [zeros, signal],
  ]) {
    const analysis = analyze(channels);

    assert.equal(analysis.status, "Ready");

    assert.equal(
      analysis.stereoBalance.status,
      "one-channel-silent"
    );
  }
});

test("silent recordings receive no ordinary screening scores", () => {
  for (const analysis of [silentMono, silentStereo]) {
    assert.equal(getTechnicalReadinessScore(analysis), null);

    // Existing unavailable-priority sentinel.
    assert.equal(getHumanizationPriorityScore(analysis), 0);

    assert.match(
      getHumanizationPriorityNote(analysis),
      /assessment.*withheld/i
    );
  }
});

test("silence guidance addresses recording integrity", () => {
  const outputs = [
    getAudioHealthRecommendation(silentStereo),
    buildArtifactClues(silentStereo),
    buildArtifactClueSentence(silentStereo),
    buildListeningFocusItems(silentStereo),
    getTechnicalFormatNotes(silentStereo),
  ];

  for (const output of outputs) {
    const content = JSON.stringify(output);

    assert.match(content, /no non-zero audio samples/i);
    assert.match(content, /source file and export settings/i);
  }
});

test("silent recordings do not generate ordinary musical revision plans", () => {
  const actions = buildHumanizationActionPlan(silentStereo);
  const sections = buildSectionReviewNotes(silentStereo);

  assert.equal(actions.length, 1);
  assert.equal(actions[0].priority, "Review");
  assert.equal(actions[0].action, "Check the source recording");

  assert.equal(sections.length, 1);
  assert.equal(sections[0].section, "Recording integrity");

  assert.doesNotMatch(
    JSON.stringify([actions, sections]),
    /Restore emotional movement|Chorus|Verse/i
  );
});

test("silent recording fact rows retain measurements but exclude heuristics", () => {
  const rows = buildAudioFactRows(
    { duration: 1, size: 176400 },
    silentStereo,
    "Draft",
    {
      includeEvidenceClassification: true,
      includeStereoBalance: true,
      includeStereoCorrelation: true,
    }
  );

  assert.ok(
    rows.some((row) =>
      row.evidenceType === "status" &&
      row.value === "Silent recording"
    )
  );

  assert.ok(
    rows.some((row) =>
      row.label === "Draft Peak" &&
      row.value === silentStereo.peakDb
    )
  );

  assert.ok(
    rows.some((row) =>
      row.label === "Draft Sample Rate" &&
      row.value === "44100 Hz"
    )
  );

  assert.ok(
    rows.some((row) =>
      row.label === "Draft Stereo Balance" &&
      row.value === "Silent stereo audio"
    )
  );

  assert.equal(
    rows.filter((row) =>
      row.evidenceType === "heuristic"
    ).length,
    0
  );
});

test("silent recording facts sentences omit musical screening scores", () => {
  const sentence = buildAudioFactsSentence(
    { duration: 1, size: 176400 },
    silentStereo
  );

  assert.match(sentence, /recording is silent/i);
  assert.match(sentence, /scores are withheld/i);

  assert.doesNotMatch(
    sentence,
    /\/100|mostly stable|dynamics are compressed/i
  );
});

test("before-after screening comparisons are withheld when either recording is silent", () => {
  const metadata = { duration: 1 };

  for (const [draft, revised] of [
    [silentStereo, ordinary],
    [ordinary, silentStereo],
    [silentMono, silentStereo],
  ]) {
    const delta = getHumanizationDelta(draft, revised);

    assert.equal(delta.length, 1);
    assert.equal(delta[0].label, "Comparison withheld");

    assert.deepEqual(
      buildBeforeAfterComparison(
        metadata, metadata, draft, revised
      ),
      []
    );

    assert.equal(
      getBeforeAfterImprovementScore(draft, revised),
      null
    );
  }
});

test("silent recordings cannot complete shared report readiness", () => {
  for (const [mode, draft, revised] of [
    ["draft", silentStereo, null],
    ["compare", silentStereo, ordinary],
    ["compare", ordinary, silentStereo],
    ["compare", silentMono, silentStereo],
  ]) {
    const context = getReportEvidenceContext({
      reviewMode: mode,
      draftAudioAnalysis: draft,
      humanizedAudioAnalysis: revised,
    });

    assert.equal(context.analysisComplete, false);
    assert.equal(context.includeDemoContent, false);
  }
});

test("ordinary non-silent recording calibration remains intact", () => {
  assert.equal(ordinary.status, "Ready");
  assert.equal(getTechnicalReadinessScore(ordinary), 78);
  assert.equal(getHumanizationPriorityScore(ordinary), 65);

  const context = getReportEvidenceContext({
    reviewMode: "compare",
    draftAudioAnalysis: ordinary,
    humanizedAudioAnalysis: ordinary,
  });

  assert.equal(context.analysisComplete, true);
});
