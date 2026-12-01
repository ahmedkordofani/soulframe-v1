import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

import {
  buildHumanizationActionPlan,
  buildAudioFactRows,
  buildAudioFactsSentence,
  buildBeforeAfterComparison,
  getHumanizationDelta,
} from "../src/analysis/audioAnalysis.js";

import {
  buildV42BeforeAfterExplanation,
  buildV42ClientToneDrafts,
} from "../src/report/reportBuilders.js";

const source = readFileSync(
  new URL("../src/App.jsx", import.meta.url),
  "utf8"
);

const start = source.indexOf(
  "function makeClientSafeAction("
);

const end = source.indexOf(
  "function buildClientActionPlanText(",
  start
);

assert.ok(start >= 0 && end > start);

const {
  makeClientSafeAction,
  buildActionPlanForTone,
} = runInNewContext(
  `${source.slice(start, end)}
  ({
    makeClientSafeAction,
    buildActionPlanForTone
  })`,
  { buildHumanizationActionPlan }
);

const privateEvidence = {
  name: "PRIVATE_RECORDING.wav",
  sha256: "a".repeat(64),
  sha256Status: "ready",
  producerNotes: "PRIVATE_NOTE",
  producerObservations: [
    { observation: "PRIVATE_OBSERVATION" },
  ],
  producerRevisionProgress: [
    { status: "PRIVATE_PROGRESS" },
  ],
  producerBeforeAfterVerifications: [
    { beforeNote: "PRIVATE_COMPARISON" },
  ],
  audioBytes: [1, 2, 3],
  audioUrl: "blob:PRIVATE_AUDIO",
};

const metadata = {
  duration: 237,
  size: 1000000,
};

const draft = {
  status: "Ready",
  peak: 0.999,
  peakDb: "-0.0 dB",
  rms: 0.4,
  averageEnergyDb: "-8.0 dB",
  sampleRate: 48000,
  channels: 2,
  clippingRisk: "High",
  dynamics: "Compressed",
  dynamicRange: 0.08,
  brightness: "Bright / Potentially Harsh",
  brightnessScore: 0.5,
  zeroCrossingRate: 0.12,
  textureStability: "Unstable / Busy",
  textureMovement: 0.5,
};

const revised = {
  ...draft,
  peak: 0.7,
  peakDb: "-3.1 dB",
  clippingRisk: "Low",
  dynamics: "Wide",
  dynamicRange: 0.3,
  brightness: "Balanced",
  brightnessScore: 0.3,
  textureStability: "Stable",
  textureMovement: 0.1,
};

function assertPrivateEvidenceExcluded(output) {
  const serialized = JSON.stringify(output);

  assert.doesNotMatch(serialized, /PRIVATE_/);
  assert.doesNotMatch(serialized, /a{64}/);
  assert.doesNotMatch(serialized, /sha256/);
  assert.doesNotMatch(serialized, /audioBytes/);
}

test("real waiting states preserve the upload recommendation", () => {
  for (const analysis of [
    null,
    { status: "Queued" },
    { status: "Analyzing audio..." },
    { status: "Unavailable" },
  ]) {
    const actions = buildActionPlanForTone(
      analysis,
      "client"
    );

    assert.equal(actions.length, 1);
    assert.equal(actions[0].priority, "Waiting");
    assert.equal(actions[0].action, "Upload audio");
  }
});

test("waiting recommendations exclude unsupported private fields", () => {
  const action = makeClientSafeAction({
    ...privateEvidence,
    action: "Upload audio",
    priority: "PRIVATE_PRIORITY",
    detail: "PRIVATE_DETAIL",
  });

  assert.equal(action.priority, "Waiting");

  assert.deepEqual(
    Object.keys(action).sort(),
    ["action", "detail", "priority"]
  );

  assertPrivateEvidenceExcluded(action);
});

test("real analysis generates compatible client recommendations", () => {
  const actions = buildActionPlanForTone(
    draft,
    "client"
  );

  assert.equal(actions.length, 4);

  assert.ok(actions.every(
    (item) => ["High", "Medium", "Low"].includes(
      item.priority
    )
  ));

  assert.ok(actions.some(
    (item) => item.action === "Refine high-frequency detail"
  ));

  assertPrivateEvidenceExcluded(actions);
});

test("real audio fact helpers exclude structured producer evidence", () => {
  const contaminatedMetadata = {
    ...metadata,
    ...privateEvidence,
  };

  const contaminatedAnalysis = {
    ...draft,
    ...privateEvidence,
  };

  const rows = buildAudioFactRows(
    contaminatedMetadata,
    contaminatedAnalysis,
    "Draft"
  );

  assert.deepEqual(
    rows,
    buildAudioFactRows(metadata, draft, "Draft")
  );

  assert.ok(rows.some(
    (row) => row.label === "Draft Duration"
  ));

  assert.ok(rows.some(
    (row) => row.label === "Draft Peak"
  ));

  const sentence = buildAudioFactsSentence(
    contaminatedMetadata,
    contaminatedAnalysis,
    "draft"
  );

  assert.equal(
    sentence,
    buildAudioFactsSentence(metadata, draft, "draft")
  );

  assert.match(sentence, /48000 Hz/);

  assertPrivateEvidenceExcluded(rows);
  assertPrivateEvidenceExcluded(sentence);
});

test("technical comparison outputs exclude private recording evidence", () => {
  const contaminatedMetadata = {
    ...metadata,
    ...privateEvidence,
  };

  const contaminatedDraft = {
    ...draft,
    ...privateEvidence,
  };

  const contaminatedRevision = {
    ...revised,
    ...privateEvidence,
  };

  const comparison = buildBeforeAfterComparison(
    contaminatedMetadata,
    contaminatedMetadata,
    contaminatedDraft,
    contaminatedRevision
  );

  assert.equal(comparison.length, 4);

  assert.deepEqual(
    comparison,
    buildBeforeAfterComparison(
      metadata,
      metadata,
      draft,
      revised
    )
  );

  const delta = getHumanizationDelta(
    contaminatedDraft,
    contaminatedRevision
  );

  assert.deepEqual(
    delta,
    getHumanizationDelta(draft, revised)
  );

  assertPrivateEvidenceExcluded(comparison);
  assertPrivateEvidenceExcluded(delta);
});

test("client comparison wording distinguishes measurements from musical judgment", () => {
  const result = buildV42BeforeAfterExplanation(
    draft,
    revised
  );

  assert.equal(result.improvementLabel, "Lower review priority");

  assert.match(
    result.clientSafeLine,
    /signal-based heuristics, not musical quality assessments/
  );

  assert.match(
    result.clientSafeLine,
    /producer confirmation by ear/
  );
});

test("client tone drafts exclude structured producer evidence", () => {
  const session = {
    projectName: "Synthetic Privacy Test",
    trackType: "Hip-Hop",
    mainConcern: "Balance",
    clientGoal: "Cleaner mix",
    ...privateEvidence,
  };

  const tones = buildV42ClientToneDrafts(
    session,
    "compare",
    { ...draft, ...privateEvidence }
  );

  assert.equal(tones.length, 3);

  assertPrivateEvidenceExcluded(tones);
});