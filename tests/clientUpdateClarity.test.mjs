import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const source = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
const start = source.indexOf("function buildClientUpdate(");
const end = source.indexOf("const DEMO_REPORT_DISCLOSURE =", start);

assert.ok(start >= 0 && end > start);

const functionSource = source.slice(start, end);

const buildClientUpdate = runInNewContext(
  `${functionSource}\nbuildClientUpdate`,
  {
    defaultProjectSession: {},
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