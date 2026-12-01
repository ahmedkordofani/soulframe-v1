import test from "node:test";
import assert from "node:assert/strict";

import {
  normalizeProjectOrigin,
  getReportEvidenceContext,
} from "../src/report/reportEvidenceContext.js";

const ready = { status: "Ready" };

const demo = {
  projectOrigin: "demo",
};

const project = {
  projectOrigin: "project",
};

test("project origin accepts only supported explicit values", () => {
  assert.equal(normalizeProjectOrigin("demo"), "demo");
  assert.equal(normalizeProjectOrigin("project"), "project");

  for (const value of [
    undefined,
    null,
    "",
    "Demo",
    "invalid",
    true,
    123,
    {},
    ["demo"],
  ]) {
    assert.equal(
      normalizeProjectOrigin(value),
      "unknown"
    );
  }
});

test("legacy projects default to evidence-only reporting", () => {
  const context = getReportEvidenceContext({
    projectSession: {
      projectName: "Legacy project",
      selectedPreset: "marcel",
    },
  });

  assert.equal(context.projectOrigin, "unknown");
  assert.equal(context.reportSource, "evidence");
  assert.equal(context.includeDemoContent, false);
  assert.equal(context.analysisState, "waiting");
});

test("explicit demos without audio retain illustrative content", () => {
  const context = getReportEvidenceContext({
    projectSession: demo,
  });

  assert.equal(context.reportSource, "demo");
  assert.equal(context.includeDemoContent, true);
  assert.equal(context.hasAudioContext, false);
  assert.equal(context.analysisComplete, false);
});

test("production projects never default to demo content", () => {
  const context = getReportEvidenceContext({
    projectSession: project,
  });

  assert.equal(context.reportSource, "evidence");
  assert.equal(context.includeDemoContent, false);
  assert.equal(context.analysisState, "waiting");
});

test("audio metadata suppresses illustrative demo assessments", () => {
  for (const key of [
    "draftAudioMetadata",
    "humanizedAudioMetadata",
  ]) {
    const context = getReportEvidenceContext({
      projectSession: demo,
      [key]: { duration: 237 },
    });

    assert.equal(context.hasAudioContext, true);
    assert.equal(context.includeDemoContent, false);
    assert.equal(context.reportSource, "evidence");
    assert.equal(context.analysisComplete, false);
  }
});

test("queued or unavailable audio analysis cannot restore demo findings", () => {
  for (const status of [
    "Queued",
    "Analyzing audio...",
    "Unavailable",
    "Error",
  ]) {
    const context = getReportEvidenceContext({
      projectSession: demo,
      draftAudioAnalysis: { status },
    });

    assert.equal(context.hasAudioContext, true);
    assert.equal(context.includeDemoContent, false);
    assert.equal(context.analysisState, "waiting");
    assert.equal(context.analysisComplete, false);
  }
});

test("draft reports require completed original analysis", () => {
  const context = getReportEvidenceContext({
    projectSession: project,
    reviewMode: "draft",
    draftAudioAnalysis: ready,
  });

  assert.equal(context.draftAnalysisReady, true);
  assert.equal(context.analysisState, "complete");
  assert.equal(context.analysisComplete, true);
  assert.equal(context.includeDemoContent, false);
});

test("comparison reports distinguish partial and complete evidence", () => {
  for (const audio of [
    { draftAudioAnalysis: ready },
    { humanizedAudioAnalysis: ready },
  ]) {
    const context = getReportEvidenceContext({
      projectSession: project,
      reviewMode: "compare",
      ...audio,
    });

    assert.equal(context.analysisState, "partial");
    assert.equal(context.analysisComplete, false);
  }

  const complete = getReportEvidenceContext({
    projectSession: project,
    reviewMode: "compare",
    draftAudioAnalysis: ready,
    humanizedAudioAnalysis: ready,
  });

  assert.equal(complete.analysisState, "complete");
  assert.equal(complete.analysisComplete, true);
});

test("revised analysis alone cannot complete a draft review", () => {
  const context = getReportEvidenceContext({
    projectSession: project,
    reviewMode: "draft",
    humanizedAudioAnalysis: ready,
  });

  assert.equal(context.hasAudioContext, true);
  assert.equal(context.revisedAnalysisReady, false);
  assert.equal(context.analysisState, "waiting");
  assert.equal(context.analysisComplete, false);
});

test("report context excludes private evidence and does not mutate inputs", () => {
  const input = {
    projectSession: {
      projectOrigin: "project",
      producerNotes: "PRIVATE_NOTE",
      producerObservations: ["PRIVATE_OBSERVATION"],
    },
    draftAudioMetadata: {
      name: "PRIVATE_RECORDING.wav",
      sha256: "a".repeat(64),
      audioBytes: [1, 2, 3],
    },
    draftAudioAnalysis: ready,
  };

  const before = JSON.stringify(input);
  const context = getReportEvidenceContext(input);
  const serialized = JSON.stringify(context);

  assert.doesNotMatch(serialized, /PRIVATE_/);
  assert.doesNotMatch(serialized, /sha256/);
  assert.doesNotMatch(serialized, /a{64}/);
  assert.doesNotMatch(serialized, /audioBytes/);
  assert.equal(JSON.stringify(input), before);
  assert.equal(context.analysisComplete, true);
});