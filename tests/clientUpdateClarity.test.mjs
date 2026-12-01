import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { getReportEvidenceContext } from "../src/report/reportEvidenceContext.js";

const source = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
const start = source.indexOf("function buildClientUpdate(");
const end = source.indexOf("const DEMO_REPORT_DISCLOSURE =", start);

assert.ok(start >= 0 && end > start);

const functionSource = source.slice(start, end);

const buildClientUpdate = runInNewContext(
  `${functionSource}\nbuildClientUpdate`,
  {
    defaultProjectSession: {},
    getReportEvidenceContext,
    getSessionValue: (session, key) => session[key] || key,
    buildAudioFactsSentence: (_metadata, analysis, label) =>
      analysis?.status === "Ready" ? `${label}: measured audio data.` : "",
    buildArtifactClueSentence: (analysis) =>
      analysis?.status === "Ready" ? "Check transient texture." : "",
  }
);

const report = {
  score: 79,
  issues: [{ time: "0:30", title: "Example vocal phrasing" }],
  priorities: ["Check vocal phrasing", "Inspect arrangement"],
};

const session = {
  projectName: "Test Recording",
  projectOrigin: "demo",
  clientName: "Test Client",
  mainConcern: "Improve clarity",
};

test("all three modes identify illustrative preset suggestions", () => {
  for (const mode of ["short", "balanced", "detailed"]) {
    const text = buildClientUpdate(report, mode, session);

    assert.match(text, /illustrative SoulFrame demo preset/);
    assert.match(text, /not from verified listening analysis/);
    assert.match(text, /approve this message before sharing/);
  }
});

test("client updates do not claim an actual listening review", () => {
  for (const mode of ["short", "balanced", "detailed"]) {
    const text = buildClientUpdate(report, mode, session);

    assert.doesNotMatch(text, /I've reviewed|I reviewed the AI draft|I went through/);
    assert.doesNotMatch(text, /79\/100|humanization score is/);
  }
});

test("measured audio facts remain separate from experimental clues", () => {
  const text = buildClientUpdate(report, "balanced", session, {
    draftAnalysis: { status: "Ready" },
  });

  assert.match(text, /draft: measured audio data/);
  assert.match(text, /Experimental signal-based listening prompts/);
  assert.match(text, /not verified AI artifacts/);
});

test("client-update manual editing mechanism remains present", () => {
  assert.match(source, /setClientUpdateDraft/);
  assert.match(source, /const setClientUpdate =/);
});


const productionSession = {
  ...session,
  projectOrigin: "project",
  producerNotes: "PRIVATE_PRODUCER_NOTE",
};

const readyAnalysis = {
  status: "Ready",
};

function assertNoDemoExamples(text) {
  assert.doesNotMatch(
    text,
    /illustrative SoulFrame demo preset/i
  );

  assert.doesNotMatch(
    text,
    /example issue prompts|example revision priorities|example priorities/i
  );

  assert.doesNotMatch(
    text,
    /Example vocal phrasing|0:30|Inspect arrangement/i
  );

  assert.doesNotMatch(text, /PRIVATE_PRODUCER_NOTE/);
  assert.doesNotMatch(text, /79\/100/);
}

test("production updates without audio do not invent findings", () => {
  for (const mode of [
    "short",
    "balanced",
    "detailed",
  ]) {
    const text = buildClientUpdate(
      null,
      mode,
      productionSession
    );

    assertNoDemoExamples(text);

    assert.match(
      text,
      /Original audio analysis is not complete/
    );

    assert.match(
      text,
      /approve this message before sharing/
    );

    assert.doesNotMatch(text, /measured audio data/);
  }
});

test("legacy project updates default to evidence-only content", () => {
  const text = buildClientUpdate(
    report,
    "balanced",
    {
      projectName: "Legacy Recording",
      clientName: "Legacy Client",
    }
  );

  assertNoDemoExamples(text);
  assert.match(text, /Legacy Recording/);
  assert.match(text, /analysis is not complete/);
});

test("audio context suppresses demo examples even in demo sessions", () => {
  for (const status of [
    "Queued",
    "Unavailable",
    "Ready",
  ]) {
    const text = buildClientUpdate(
      report,
      "balanced",
      session,
      {
        draftMetadata: { duration: 237 },
        draftAnalysis: { status },
      }
    );

    assertNoDemoExamples(text);

    assert.match(
      text,
      /Technical measurements do not establish musical improvement/
    );
  }
});

test("partial comparisons report only the available analyzed recording", () => {
  for (const side of ["draft", "revised"]) {
    const text = buildClientUpdate(
      report,
      "balanced",
      productionSession,
      {
        reviewMode: "compare",
        draftAnalysis:
          side === "draft" ? readyAnalysis : null,
        humanizedAnalysis:
          side === "revised" ? readyAnalysis : null,
      }
    );

    assertNoDemoExamples(text);

    assert.match(
      text,
      /before\/after comparison is incomplete/
    );

    if (side === "draft") {
      assert.match(text, /draft: measured audio data/);

      assert.doesNotMatch(
        text,
        /humanized edit: measured audio data/
      );
    } else {
      assert.match(
        text,
        /humanized edit: measured audio data/
      );

      assert.doesNotMatch(
        text,
        /draft: measured audio data/
      );
    }
  }
});

test("complete comparisons retain both recordings without claiming musical improvement", () => {
  const text = buildClientUpdate(
    report,
    "detailed",
    productionSession,
    {
      reviewMode: "compare",
      draftAnalysis: readyAnalysis,
      humanizedAnalysis: readyAnalysis,
    }
  );

  assertNoDemoExamples(text);

  assert.match(
    text,
    /Both recordings have completed technical analysis/
  );

  assert.match(text, /draft: measured audio data/);

  assert.match(
    text,
    /humanized edit: measured audio data/
  );

  assert.match(
    text,
    /Technical measurements do not establish musical improvement/
  );

  assert.match(
    text,
    /approve this message before sharing/
  );
});

test("draft updates exclude retained revised analysis", () => {
  const text = buildClientUpdate(
    report,
    "balanced",
    productionSession,
    {
      reviewMode: "draft",
      draftAnalysis: readyAnalysis,
      humanizedAnalysis: readyAnalysis,
    }
  );

  assertNoDemoExamples(text);

  assert.match(text, /draft: measured audio data/);

  assert.doesNotMatch(
    text,
    /humanized edit: measured audio data/
  );

  assert.doesNotMatch(
    text,
    /Both recordings have completed/
  );
});
