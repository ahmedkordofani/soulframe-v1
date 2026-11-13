import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const source = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
const start = source.indexOf("function buildFullReportText(");
const end = source.indexOf("function makeSafeFileName(", start);

assert.ok(start >= 0 && end > start);

const buildReport = runInNewContext(
  `${source.slice(start, end)}\nbuildFullReportText`,
  {
    DEMO_REPORT_DISCLOSURE: "Illustrative demo preset.",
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

function makeReport(reportTone) {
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
      clientName: "Test Client",
    },
    draftAudioMetadata: null,
    humanizedAudioMetadata: null,
    draftAudioAnalysis: null,
    humanizedAudioAnalysis: null,
    clientUpdate: "Draft client update requiring producer review.",
    reportTone,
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
