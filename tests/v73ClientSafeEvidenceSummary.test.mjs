import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

import {
  getReportEvidenceContext,
} from "../src/report/reportEvidenceContext.js";

const source = readFileSync(
  new URL("../src/App.jsx", import.meta.url),
  "utf8"
);

const match = source.match(
  /^function buildEvidenceAwareClientSafeSummaryText\([\s\S]*?^\}[ \t]*\r?$/m
);

assert.ok(match);

const buildSummary = runInNewContext(
  `${match[0]}\nbuildEvidenceAwareClientSafeSummaryText`,
  {
    getReportEvidenceContext,

    getSessionValue: (session, key) =>
      session?.[key] || "Not specified",

    buildClientSafeReportSummaryText:
      () => "Illustrative demo summary",

    getHumanizationPriorityScore:
      (analysis) => analysis.priority,

    getHumanizationPriorityLabel:
      () => "Review recommended",

    getTechnicalReadinessScore:
      (analysis) => analysis.readiness,

    buildActionPlanForTone: (_analysis, tone) => {
      assert.equal(tone, "client");

      return [{
        action: "Review recording",
        detail: "Confirm the next revision step.",
      }];
    },
  }
);

const project = {
  projectOrigin: "project",
  projectName: "Production Recording",
  clientName: "Test Client",
  producerNotes: "PRIVATE_PRODUCER_NOTE",
};

const demo = {
  ...project,
  projectOrigin: "demo",
};

const sampleReport = {
  priorities: ["PRIVATE_DEMO_PRIORITY"],
  issues: ["PRIVATE_DEMO_ISSUE"],
  score: 84,
};

const original = {
  status: "Ready",
  priority: 39,
  readiness: 95,
};

const revised = {
  status: "Ready",
  priority: 57,
  readiness: 78,
};

function summarize(overrides = {}) {
  return buildSummary({
    projectSession: project,
    report: sampleReport,
    ...overrides,
  });
}

test("explicit audio-free demos preserve the demo summary", () => {
  assert.equal(
    summarize({ projectSession: demo }),
    "Illustrative demo summary"
  );
});

test("legacy projects default to evidence-only summaries", () => {
  const text = summarize({
    projectSession: {
      projectName: "Legacy Recording",
    },
  });

  assert.match(text, /PROJECT EVIDENCE/);
  assert.match(text, /Legacy Recording/);
  assert.match(text, /Awaiting completed audio analysis/);
  assert.doesNotMatch(text, /Illustrative demo summary/);
  assert.doesNotMatch(text, /\/100/);
});

test("audio metadata suppresses illustrative demo summaries", () => {
  const text = summarize({
    projectSession: demo,
    draftAudioMetadata: { duration: 237 },
  });

  assert.match(text, /PROJECT EVIDENCE/);
  assert.doesNotMatch(text, /Illustrative demo summary/);
});

test("pending analysis cannot generate technical scores", () => {
  const text = summarize({
    draftAudioAnalysis: {
      status: "Queued",
      priority: 99,
      readiness: 100,
    },
  });

  assert.match(text, /No technical assessment is assigned/);
  assert.doesNotMatch(text, /\/100/);
  assert.doesNotMatch(text, /Review recording/);
});

test("partial comparisons report only the available analysis", () => {
  for (const [draft, edit, label, score, excluded] of [
    [original, null, "Original recording", "95/100", "78/100"],
    [null, revised, "Revised recording", "78/100", "95/100"],
  ]) {
    const text = summarize({
      reviewMode: "compare",
      draftAudioAnalysis: draft,
      humanizedAudioAnalysis: edit,
    });

    assert.match(text, /Technical comparison is incomplete/);
    assert.ok(text.includes(label));
    assert.ok(text.includes(score));
    assert.ok(!text.includes(excluded));

    assert.doesNotMatch(
      text,
      /Both recordings have completed/
    );
  }
});

test("complete comparisons label revised technical indicators", () => {
  const text = summarize({
    reviewMode: "compare",
    draftAudioAnalysis: original,
    humanizedAudioAnalysis: revised,
  });

  assert.match(text, /Both recordings have completed/);
  assert.match(text, /Signal-based indicators: Revised recording/);
  assert.match(text, /57\/100/);
  assert.match(text, /78\/100/);
  assert.match(text, /not musical quality scores/);
});

test("draft summaries ignore retained revised analysis", () => {
  const text = summarize({
    reviewMode: "draft",
    draftAudioAnalysis: original,
    humanizedAudioAnalysis: revised,
  });

  assert.match(text, /Signal-based indicators: Original recording/);
  assert.match(text, /95\/100/);
  assert.doesNotMatch(text, /78\/100|57\/100/);
});

test("production summaries preserve privacy and approval requirements", () => {
  const text = summarize({
    draftAudioMetadata: {
      name: "PRIVATE_RECORDING.wav",
      sha256: "a".repeat(64),
    },
    draftAudioAnalysis: original,
  });

  assert.doesNotMatch(text, /PRIVATE_/);
  assert.doesNotMatch(text, /sha256|a{64}/);
  assert.doesNotMatch(text, /84\/100/);

  assert.match(text, /Review recording/);
  assert.match(text, /do not establish musical improvement/);
  assert.match(text, /Producer listening review and approval/);
});

test("live summary export uses the evidence-aware builder", () => {
  const handler = source.match(
    /^  async function handleCopyClientSafeSummary\(\) \{[\s\S]*?^  \}/m
  );

  assert.ok(handler);

  assert.match(
    handler[0],
    /buildEvidenceAwareClientSafeSummaryText\(\{/
  );

  assert.doesNotMatch(
    handler[0],
    /buildClientSafeReportSummaryText\(/
  );

  for (const key of [
    "projectSession",
    "reviewMode",
    "draftAudioMetadata",
    "humanizedAudioMetadata",
    "draftAudioAnalysis",
    "humanizedAudioAnalysis",
  ]) {
    assert.ok(handler[0].includes(key), key);
  }
});
