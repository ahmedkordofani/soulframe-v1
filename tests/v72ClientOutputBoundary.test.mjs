import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { getReportEvidenceContext } from "../src/report/reportEvidenceContext.js";

const source = readFileSync(
  new URL("../src/App.jsx", import.meta.url),
  "utf8"
);

function section(start, end) {
  const first = source.indexOf(start);
  const last = source.indexOf(end, first + start.length);

  assert.ok(first >= 0, `Missing source: ${start}`);
  assert.ok(last > first, `Missing boundary: ${end}`);

  return source.slice(first, last);
}

const mapperSource = section(
  "function makeClientSafeAction(",
  "function buildClientActionPlanText("
);

const reportSource = section(
  "function buildFullReportText(",
  "function makeSafeFileName("
);

const knownAction = {
  priority: "High",
  action: "Smooth harsh top-end",
  detail: "PRIVATE_TECHNICAL_DETAIL",
  producerNotes: "PRIVATE_PRODUCER_NOTE",
  producerObservations: [
    { observation: "PRIVATE_OBSERVATION" },
  ],
  originalAudio: {
    sha256: "a".repeat(64),
    audioBytes: [1, 2, 3],
  },
};

const unknownAction = {
  priority: "PRIVATE_PRIORITY",
  action: "PRIVATE_UNKNOWN_ACTION",
  detail: "PRIVATE_UNKNOWN_DETAIL",
};

function createScenario(actions = [knownAction]) {
  return runInNewContext(
    `${mapperSource}
    ${reportSource}
    ({
      makeClientSafeAction,
      buildActionPlanForTone,
      buildFullReportText
    })`,
    {
      buildHumanizationActionPlan: () => actions,
      getReportEvidenceContext,
      buildClientUpdate: () => "Current evidence requires producer approval.",

      DEMO_REPORT_DISCLOSURE:
        "Illustrative demo preset.",

      getSessionValue: (session, key) =>
        session[key] || "Not specified",

      buildAudioFactRows: () => [
        { label: "Channels", value: "2" },
      ],

      buildBeforeAfterComparison: () => [],
      buildArtifactClues: () => [],
      buildSectionReviewNotes: () => [],
      buildListeningFocusItems: () => [],
      buildDeliveryChecklist: () => [],
      getTechnicalReadinessScore: () => 70,
      getHumanizationPriorityScore: () => 52,
      getHumanizationPriorityLabel: () => "Review",
      getHumanizationPriorityNote: () =>
        "Human review required.",
      getHumanizationDelta: () => [],
    }
  );
}

function reportInput(reportTone, reviewMode = "draft") {
  return {
    report: {
      verdict: "Demo verdict",
      score: 79,
      summary: "Illustrative report",
      priorities: ["Check balance"],
      issues: [],
    },

    projectSession: {
      projectName: "Synthetic Privacy Test",
      clientName: "Test Client",
      producerNotes: "PRIVATE_SESSION_NOTE",
    },

    reviewMode,
    reportTone,

    draftAudioMetadata: {
      name: "Original.mp3",
      sha256: "a".repeat(64),
    },

    humanizedAudioMetadata: {
      name: "Revision.wav",
      sha256: "b".repeat(64),
    },

    draftAudioAnalysis: null,
    humanizedAudioAnalysis: null,

    clientUpdate:
      "Client message awaiting producer approval.",

    producerObservations: [
      { observation: "PRIVATE_OBSERVATION" },
    ],

    producerRevisionProgress: [
      { status: "PRIVATE_PROGRESS" },
    ],

    producerBeforeAfterVerifications: [
      { beforeNote: "PRIVATE_COMPARISON" },
    ],
  };
}

test("known client actions expose exactly three permitted fields", () => {
  const { makeClientSafeAction } = createScenario();

  const result = makeClientSafeAction(knownAction);

  assert.deepEqual(
    Object.keys(result).sort(),
    ["action", "detail", "priority"]
  );

  assert.equal(
    result.action,
    "Refine high-frequency detail"
  );

  assert.equal(result.priority, "High");
  assert.doesNotMatch(JSON.stringify(result), /PRIVATE_/);
  assert.doesNotMatch(JSON.stringify(result), /sha256/);
  assert.doesNotMatch(JSON.stringify(result), /a{64}/);
});

test("recognised priority labels remain unchanged", () => {
  const { makeClientSafeAction } = createScenario();

  for (const priority of [
    "High",
    "Medium",
    "Low",
    "Review",
  ]) {
    const result = makeClientSafeAction({
      ...knownAction,
      priority,
    });

    assert.equal(result.priority, priority);
  }
});

test("unsupported priority values cannot expose private information", () => {
  const { makeClientSafeAction } = createScenario();

  for (const priority of [
    "PRIVATE_PRIORITY",
    null,
    undefined,
    123,
    { text: "PRIVATE_PRIORITY" },
    ["High"],
  ]) {
    const result = makeClientSafeAction({
      ...knownAction,
      priority,
    });

    assert.equal(result.priority, "Review");
    assert.doesNotMatch(
      JSON.stringify(result),
      /PRIVATE_/
    );
  }
});

test("client full reports sanitize known and unknown recommendations", () => {
  const { buildFullReportText } = createScenario([
    {
      ...knownAction,
      priority: "PRIVATE_PRIORITY",
    },
    unknownAction,
  ]);

  for (const mode of ["draft", "compare"]) {
    const output = buildFullReportText(
      reportInput("client", mode)
    );

    assert.match(
      output,
      /SOULFRAME CLIENT-FRIENDLY HUMANIZATION REPORT/
    );

    assert.match(output, /CLIENT-SAFE ACTION PLAN/);
    assert.match(output, /Refine high-frequency detail/);
    assert.match(output, /Confirm the next revision step/);
    assert.match(output, /\[Review\]/);
    assert.match(output, /ASSESSMENT SOURCE: PROJECT EVIDENCE/);
    assert.doesNotMatch(output, /Demo Preset Humanization Score/);
    assert.match(output, /REAL AUDIO FACTS/);

    assert.doesNotMatch(output, /PRIVATE_/);
    assert.doesNotMatch(output, /a{64}|b{64}/);
    assert.doesNotMatch(output, /SECTION-BY-SECTION REVIEW NOTES/);
    assert.doesNotMatch(output, /PRODUCER LISTENING FOCUS/);
  }
});

test("producer full reports retain original technical recommendations", () => {
  const { buildFullReportText } = createScenario();

  const output = buildFullReportText(
    reportInput("producer")
  );

  assert.match(
    output,
    /SOULFRAME PRODUCER HUMANIZATION REPORT/
  );

  assert.match(output, /Smooth harsh top-end/);
  assert.match(output, /PRIVATE_TECHNICAL_DETAIL/);
  assert.match(output, /PRODUCER LISTENING FOCUS/);
});

test("client mapping does not mutate original producer evidence", () => {
  const before = JSON.stringify(knownAction);

  const {
    buildActionPlanForTone,
    buildFullReportText,
  } = createScenario();

  buildActionPlanForTone(null, "client");

  buildFullReportText(reportInput("client"));

  assert.equal(JSON.stringify(knownAction), before);

  const producer = buildActionPlanForTone(
    null,
    "producer"
  );

  assert.equal(producer[0], knownAction);
});