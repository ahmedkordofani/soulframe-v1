import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { getReportEvidenceContext } from "../src/report/reportEvidenceContext.js";

const source = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
const start = source.indexOf("function buildFullReportText(");
const end = source.indexOf("function makeSafeFileName(", start);

assert.ok(start >= 0 && end > start);

const updateStart = source.indexOf("function buildClientUpdate(");
const updateEnd = source.indexOf("const DEMO_REPORT_DISCLOSURE =", updateStart);

assert.ok(updateStart >= 0 && updateEnd > updateStart);

const updateSource = source.slice(updateStart, updateEnd);

const buildReport = runInNewContext(
  `${updateSource}\n${source.slice(start, end)}\nbuildFullReportText`,
  {
    DEMO_REPORT_DISCLOSURE: "Illustrative demo preset.",
    getReportEvidenceContext,
    defaultProjectSession: {},
    buildAudioFactsSentence: (_metadata, analysis, label) =>
      analysis?.status === "Ready" ? `${label}: measured audio data.` : "",
    buildArtifactClueSentence: () => "",
    getSessionValue: (session, key) => session[key] || "Not specified",
    buildAudioFactRows: () => [{ label: "Draft Channels", value: "2" }],
    buildBeforeAfterComparison: () => [],
    buildActionPlanForTone: () => [
      { priority: "Review", action: "Check balance", detail: "Confirm by listening" },
    ],
    buildArtifactClues: () => [],
    buildSectionReviewNotes: () => [
      { section: "Verse", note: "Internal production note" },
    ],
    buildListeningFocusItems: () => ["Check vocal phrasing"],
    buildDeliveryChecklist: () => [
      { label: "Producer approval", status: "Pending" },
    ],
    getTechnicalReadinessScore: () => 70,
    getHumanizationPriorityScore: () => 52,
    getHumanizationPriorityLabel: () => "Review",
    getHumanizationPriorityNote: () => "Human review required.",
    getHumanizationDelta: () => [],
  }
);

function makeReport(reportTone, overrides = {}) {
  return buildReport({
    report: {
      verdict: "Demo verdict",
      score: 79,
      summary: "Illustrative report",
      priorities: ["Check vocal texture"],
      issues: [
        {
          time: "0:30",
          title: "Example issue",
          note: "Illustrative only",
          fix: "Verify by listening",
        },
      ],
    },
    reviewMode: "draft",
    projectSession: {
      projectName: "Test Recording",
      projectOrigin: "demo",
      clientName: "Test Client",
    },
    draftAudioMetadata: null,
    humanizedAudioMetadata: null,
    draftAudioAnalysis: null,
    humanizedAudioAnalysis: null,
    clientUpdate: "Draft client update requiring producer review.",
    reportTone,
    ...overrides,
  });
}

test("producer report retains internal review sections", () => {
  const text = makeReport("producer");

  assert.match(text, /SECTION-BY-SECTION REVIEW NOTES/);
  assert.match(text, /PRODUCER LISTENING FOCUS/);
  assert.match(text, /CLIENT DELIVERY CHECKLIST/);
  assert.match(text, /Internal production note/);
  assert.match(text, /SAMPLE ISSUES \(DEMO PRESET - VERIFY BY LISTENING\)/);
});

test("client report excludes internal producer sections", () => {
  const text = makeReport("client");

  assert.doesNotMatch(text, /SECTION-BY-SECTION REVIEW NOTES/);
  assert.doesNotMatch(text, /PRODUCER LISTENING FOCUS/);
  assert.doesNotMatch(text, /CLIENT DELIVERY CHECKLIST/);
  assert.doesNotMatch(text, /Internal production note/);
  assert.doesNotMatch(text, /DETECTED ISSUES/);
});

test("client report retains its essential content", () => {
  const text = makeReport("client");

  assert.match(text, /ASSESSMENT SOURCE: DEMO PRESET/);
  assert.match(text, /REAL AUDIO FACTS/);
  assert.match(text, /Draft Channels: 2/);
  assert.match(text, /CLIENT-FRIENDLY FOCUS AREAS/);
  assert.match(text, /CLIENT-SAFE ACTION PLAN/);
  assert.match(text, /SAMPLE PRIORITIES \(DEMO PRESET\)/);
  assert.match(text, /CLIENT UPDATE/);
});

test("both export formats identify demo verdicts and scores", () => {
  for (const tone of ["producer", "client"]) {
    const text = makeReport(tone);

    assert.match(text, /Demo Preset Verdict \(not verified\): Demo verdict/);
    assert.match(text, /Demo Preset Humanization Score \(not measured\): 79\/100/);
    assert.match(text, /Demo Preset Summary \(illustrative\): Illustrative report/);

    assert.doesNotMatch(text, /^Verdict: /m);
    assert.doesNotMatch(text, /^SoulFrame Score: /m);
  }
});


const productionSession = {
  projectName: "Production Recording",
  clientName: "Production Client",
  projectOrigin: "project",
  producerNotes: "PRIVATE_SESSION_NOTE",
};

const ready = { status: "Ready" };

function assertNoDemoContent(text) {
  assert.doesNotMatch(
    text,
    /ASSESSMENT SOURCE: DEMO PRESET/
  );

  assert.doesNotMatch(
    text,
    /Demo Preset Verdict|Demo Preset Humanization Score|Demo Preset Summary/
  );

  assert.doesNotMatch(
    text,
    /SAMPLE PRIORITIES|SAMPLE ISSUES/
  );

  assert.doesNotMatch(
    text,
    /79\/100|Demo verdict|Illustrative report|Example issue/
  );

  assert.doesNotMatch(
    text,
    /STALE_CLIENT_UPDATE|PRIVATE_SESSION_NOTE/
  );
}

test("production reports without audio exclude all demo assessments", () => {
  for (const tone of ["producer", "client"]) {
    const text = makeReport(tone, {
      projectSession: productionSession,
      report: null,
      clientUpdate: "STALE_CLIENT_UPDATE",
    });

    assertNoDemoContent(text);

    assert.match(
      text,
      /ASSESSMENT SOURCE: PROJECT EVIDENCE/
    );

    assert.match(
      text,
      /Technical audio analysis is pending/
    );

    assert.match(
      text,
      /Original audio analysis is not complete/
    );

    assert.match(
      text,
      /approve this message before sharing/
    );
  }
});

test("legacy project reports remain evidence-only", () => {
  const text = makeReport("client", {
    projectSession: {
      projectName: "Legacy Project",
      clientName: "Legacy Client",
    },
  });

  assertNoDemoContent(text);
  assert.match(text, /Legacy Project/);
  assert.match(text, /PROJECT EVIDENCE/);
});

test("audio context suppresses illustrative demo content", () => {
  for (const status of ["Queued", "Unavailable", "Ready"]) {
    const text = makeReport("client", {
      draftAudioMetadata: { duration: 237 },
      draftAudioAnalysis: { status },
    });

    assertNoDemoContent(text);
    assert.match(text, /PROJECT EVIDENCE/);
  }
});

test("partial comparisons do not claim complete before-after evidence", () => {
  for (const side of ["draft", "revised"]) {
    const text = makeReport("client", {
      projectSession: productionSession,
      reviewMode: "compare",
      draftAudioAnalysis: side === "draft" ? ready : null,
      humanizedAudioAnalysis: side === "revised" ? ready : null,
    });

    assertNoDemoContent(text);

    assert.match(
      text,
      /Technical analysis is incomplete/
    );

    assert.match(
      text,
      /both recordings require completed technical analysis/
    );

    assert.match(
      text,
      /no before\/after conclusion is available/
    );

    assert.doesNotMatch(
      text,
      /Both recordings have completed technical analysis/
    );
  }
});

test("complete production comparisons generate fresh evidence-based updates", () => {
  const text = makeReport("client", {
    projectSession: productionSession,
    reviewMode: "compare",
    draftAudioAnalysis: ready,
    humanizedAudioAnalysis: ready,
    clientUpdate: "STALE_CLIENT_UPDATE",
  });

  assertNoDemoContent(text);

  assert.match(
    text,
    /Both recordings have completed technical analysis/
  );

  assert.match(text, /draft: measured audio data/);
  assert.match(text, /humanized edit: measured audio data/);
  assert.match(text, /CLIENT-SAFE ACTION PLAN/);

  assert.match(
    text,
    /Technical measurements do not establish musical improvement/
  );

  assert.doesNotMatch(text, /Comparison pending/);
});

test("draft reports do not include retained revised analysis", () => {
  const text = makeReport("client", {
    projectSession: productionSession,
    reviewMode: "draft",
    draftAudioAnalysis: ready,
    humanizedAudioAnalysis: ready,
  });

  assertNoDemoContent(text);

  assert.match(text, /draft: measured audio data/);

  assert.doesNotMatch(
    text,
    /humanized edit: measured audio data/
  );

  assert.doesNotMatch(
    text,
    /BEFORE \/ AFTER COMPARISON/
  );
});
