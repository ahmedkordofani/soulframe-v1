import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

import {
  getReportEvidenceContext,
} from "../src/report/reportEvidenceContext.js";

import {
  buildProductionRevisionPriorities,
} from "../src/report/reportWorkflowEvidence.js";

const source = readFileSync(
  new URL("../src/App.jsx", import.meta.url),
  "utf8"
);

function extract(name) {
  const pattern = new RegExp(
    `^function ${name}\\([\\s\\S]*?^\\}[ \\t]*\\r?$`,
    "m"
  );

  const match = source.match(pattern);

  assert.ok(match, name);
  return match[0];
}

const builders = runInNewContext(
  [
    extract("buildRevisionChecklistItems"),
    extract("buildRevisionChecklistText"),
    extract("buildHumanizationBrief"),
    "({ buildRevisionChecklistItems, buildRevisionChecklistText, buildHumanizationBrief })",
  ].join("\n"),
  {
    getReportEvidenceContext,
    buildProductionRevisionPriorities,
    getSessionValue: (session, key) =>
      session?.[key] || "Not specified",
  }
);

const project = {
  projectName: "Production Recording",
  clientName: "Test Client",
  projectOrigin: "project",
  producerNotes: "PRIVATE_PRODUCER_NOTE",
};

const demo = {
  ...project,
  projectOrigin: "demo",
};

const sampleReport = {
  priorities: ["PRIVATE_DEMO_PRIORITY"],
  score: 84,
};

const ready = {
  status: "Ready",
  brightness: "Bright / Potentially Harsh",
  textureStability: "Unstable / Busy",
  dynamics: "Compressed",
  clippingRisk: "High",
};

function checklist(overrides = {}) {
  const options = {
    projectSession: project,
    reviewMode: "draft",
    ...overrides,
  };

  const context = getReportEvidenceContext(options);

  const activeAnalysis = context.revisedAnalysisReady
    ? options.humanizedAudioAnalysis
    : context.draftAnalysisReady
      ? options.draftAudioAnalysis
      : null;

  return builders.buildRevisionChecklistText(
    options.projectSession,
    sampleReport,
    activeAnalysis,
    context.reviewMode,
    context
  );
}

test("production checklists exclude illustrative priorities", () => {
  const text = checklist();

  assert.match(text, /PROJECT EVIDENCE/);
  assert.match(text, /analysis of the original recording/);
  assert.doesNotMatch(text, /PRIVATE_DEMO_PRIORITY/);
  assert.match(text, /Approval Required/);
});

test("explicit audio-free demos retain labelled sample priorities", () => {
  const text = checklist({ projectSession: demo });

  assert.match(text, /ILLUSTRATIVE DEMO PRESET/);
  assert.match(text, /PRIVATE_DEMO_PRIORITY/);
});

test("audio context suppresses demo checklist content", () => {
  const text = checklist({
    projectSession: demo,
    draftAudioMetadata: { duration: 237 },
  });

  assert.match(text, /PROJECT EVIDENCE/);
  assert.doesNotMatch(text, /PRIVATE_DEMO_PRIORITY/);
  assert.doesNotMatch(text, /Tone Check|Headroom Check/);
});

test("partial comparisons identify the missing recording", () => {
  for (const [audio, missing] of [
    [{ draftAudioAnalysis: ready }, "revised"],
    [{ humanizedAudioAnalysis: ready }, "original"],
  ]) {
    const text = checklist({
      reviewMode: "compare",
      ...audio,
    });

    assert.ok(
      text.includes(`analysis of the ${missing} recording`)
    );

    assert.match(text, /conclusions pending/);
    assert.match(text, /Headroom Check/);
    assert.doesNotMatch(text, /PRIVATE_DEMO_PRIORITY/);
  }
});

test("completed comparisons retain technical checks and approval", () => {
  const text = checklist({
    reviewMode: "compare",
    draftAudioAnalysis: ready,
    humanizedAudioAnalysis: ready,
  });

  for (const marker of [
    "Tone Check",
    "Texture Check",
    "Dynamics Check",
    "Headroom Check",
    "Listening Verification",
    "Playback Check",
    "Approval Required",
  ]) {
    assert.ok(text.includes(marker), marker);
  }

  assert.match(text, /improved, worsened or preserved/);
  assert.doesNotMatch(text, /conclusions pending/);
});

test("legacy projects and private evidence remain protected", () => {
  const text = checklist({
    projectSession: {
      projectName: "Legacy Recording",
      producerNotes: "PRIVATE_PRODUCER_NOTE",
    },
    draftAudioMetadata: {
      name: "PRIVATE_FILENAME",
      sha256: "a".repeat(64),
    },
    draftAudioAnalysis: ready,
  });

  assert.match(text, /PROJECT EVIDENCE/);
  assert.doesNotMatch(text, /PRIVATE_|sha256|a{64}/);
});

test("humanization briefs distinguish demo and production context", () => {
  const demoBrief = builders.buildHumanizationBrief(
    demo,
    sampleReport,
    getReportEvidenceContext({ projectSession: demo })
  );

  assert.match(demoBrief, /Illustrative demo priority/);
  assert.match(demoBrief, /PRIVATE_DEMO_PRIORITY/);

  for (const session of [project, demo]) {
    const brief = builders.buildHumanizationBrief(
      session,
      sampleReport,
      getReportEvidenceContext({
        projectSession: session,
        draftAudioAnalysis: ready,
      })
    );

    assert.match(brief, /Next review step/);
    assert.match(brief, /Review original technical findings/);
    assert.doesNotMatch(brief, /PRIVATE_/);
  }
});

test("live checklist exports and intake callers use evidence context", () => {
  const panel = extract("RevisionChecklistPanel");

  const calls = panel.match(
    /buildRevisionChecklistText\([^)]*\)/g
  );

  assert.equal(calls.length, 2);

  for (const call of calls) {
    assert.match(call, /evidenceContext/);
    assert.doesNotMatch(call, /producerObservations/);
  }

  assert.match(
    panel,
    /buildRevisionChecklistItems\(report, activeAnalysis, reviewMode, evidenceContext\)/
  );

  assert.match(
    panel,
    /<ProducerRevisionTasksSection\b[^>]*mode="checklist"/
  );

  for (const file of [
    "../src/App.jsx",
    "../src/demo/ClassicDemo.jsx",
  ]) {
    const content = readFileSync(
      new URL(file, import.meta.url),
      "utf8"
    );

    const caller = content.match(
      /<ProjectIntake\b[^\n]*\/>/
    );

    assert.ok(caller, file);

    for (const prop of [
      "reviewMode",
      "draftAudioMetadata",
      "humanizedAudioMetadata",
      "draftAudioAnalysis",
      "humanizedAudioAnalysis",
    ]) {
      assert.ok(
        caller[0].includes(`${prop}={${prop}}`),
        prop
      );
    }
  }
});
