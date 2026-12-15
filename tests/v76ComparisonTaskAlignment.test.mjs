import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildProducerEvidenceSummary as summarize } from "../src/listening/producerEvidenceSummary.js";
import { buildProducerWorkflowGuidance as guide } from "../src/listening/producerWorkflowGuidance.js";

const date = "2026-12-15T00:00:00.000Z";
const original = { name: "private-draft.wav", size: 100, sha256: "a".repeat(64) };
const revised = { name: "private-edit.wav", size: 200, sha256: "b".repeat(64) };
const observation = (id) => ({
  id, timestampSeconds: 1, severity: "High", category: "Texture",
  observation: "PRIVATE_NOTE", suggestedAction: "PRIVATE_ACTION",
  evidenceStatus: "producer-confirmed", createdAt: date,
});
const progress = (observationId, status = "verified") => ({
  observationId, status, updatedAt: date, verifiedAt: status === "verified" ? date : null,
});
const comparison = (observationId, outcome = "improved") => ({
  observationId, outcome, originalAudio: original, revisedAudio: revised,
  beforeNote: "PRIVATE_BEFORE", afterNote: "PRIVATE_AFTER",
  confirmedAt: date, evidenceStatus: "producer-confirmed", audience: "producer",
});
const fixture = () => ({
  reviewMode: "compare", projectSession: { projectOrigin: "project" },
  observations: [observation("task-a")], progress: [progress("task-a")],
  verifications: [comparison("task-a")],
  originalMetadata: { ...original, sha256Status: "ready" },
  revisedMetadata: { ...revised, sha256Status: "ready" },
  originalUrl: "blob:original", revisedUrl: "blob:revised",
  draftAudioAnalysis: { status: "Ready" }, humanizedAudioAnalysis: { status: "Ready" },
});
const counts = (missing = 0, review = 0, open = 0) => ({
  verifiedWithoutCurrentComparison: missing,
  verifiedWithCurrentReviewOutcome: review,
  openWithCurrentImprovedOutcome: open,
});
const detail = (result, id) => result.recommendations.find((item) => item.id === id)?.detail ?? "";

test("matching improved comparison and recorded verification do not imply approval", () => {
  const result = guide(fixture());
  assert.deepEqual(result.summary.comparisonTaskAlignment, counts());
  assert.equal(result.summary.recordedProgress.verified, 1);
  assert.equal(result.producerApprovalRequired, true);
});

test("verified tasks with missing, changed, pending or legacy comparisons require review", () => {
  for (const overrides of [
    { verifications: [] }, { originalUrl: "" },
    { revisedMetadata: { ...revised, sha256Status: "ready", sha256: "c".repeat(64) } },
    { revisedMetadata: { ...revised, sha256Status: "pending" } },
    { verifications: [{ ...comparison("task-a"), originalAudio: { name: original.name, size: original.size } }] },
  ]) {
    const result = summarize({ ...fixture(), ...overrides });
    assert.deepEqual(result.comparisonTaskAlignment, counts(1));
    assert.equal(result.recordedProgress.verified, 1);
  }
});

test("every matched non-improved outcome remains a review item for verified tasks", () => {
  for (const outcome of ["partially-improved", "unchanged", "worsened", "inconclusive"]) {
    const result = guide({ ...fixture(), verifications: [comparison("task-a", outcome)] });
    assert.deepEqual(result.summary.comparisonTaskAlignment, counts(0, 1));
    assert.match(detail(result, "recheck-verified-tasks"), /Recorded verified tasks with a matched outcome requiring review: 1/);
    assert.equal(result.summary.recordedProgress.verified, 1);
  }
});

test("improved outcomes cannot automatically close any open task status", () => {
  for (const recorded of [[], ...["pending", "in-progress", "needs-review"].map((status) => [progress("task-a", status)])]) {
    const result = guide({ ...fixture(), progress: recorded });
    assert.deepEqual(result.summary.comparisonTaskAlignment, counts(0, 0, 1));
    assert.match(detail(result, "review-open-tasks"), /Open tasks with an improved listening outcome/);
    assert.equal(result.summary.recordedOpenTaskCount, 1);
  }
});

test("mixed records are joined by observation identity, not aggregate totals", () => {
  const input = { ...fixture(), observations: ["a", "b", "c", "d", "e"].map(observation),
    progress: [progress("a"), progress("b"), progress("d")],
    verifications: [comparison("b", "worsened"), comparison("c"), comparison("d"), comparison("e", "unchanged")],
  };
  const before = JSON.stringify(input);
  const result = guide(input);
  assert.deepEqual(result.summary.comparisonTaskAlignment, counts(1, 1, 1));
  assert.match(detail(result, "recheck-verified-tasks"), /Recorded verified tasks without a current matched listening comparison: 1/);
  assert.equal(JSON.stringify(input), before);
  assert.doesNotMatch(JSON.stringify(result), /PRIVATE_|private-draft|private-edit|blob:|sha256|a{64}|b{64}/);
});

test("draft mode ignores retained comparisons for task alignment", () => {
  const result = guide({ ...fixture(), reviewMode: "draft" });
  assert.equal(result.summary.comparisonTaskAlignment, null);
  assert.doesNotMatch(detail(result, "recheck-verified-tasks"), /current matched|matched outcome/);
});

test("incomplete technical analysis does not surface alignment-specific guidance", () => {
  const result = guide({ ...fixture(), humanizedAudioAnalysis: null, verifications: [] });
  assert.deepEqual(result.summary.comparisonTaskAlignment, counts(1));
  assert.doesNotMatch(detail(result, "recheck-verified-tasks"), /current matched/);
  assert.equal(result.analysisState, "partial");
});

test("silent recording integrity takes precedence over alignment guidance", () => {
  const result = guide({ ...fixture(), humanizedAudioAnalysis: { status: "Silent recording", peak: 0 } });
  assert.equal(result.recordingIntegrityBlocked, true);
  assert.deepEqual(result.recommendations.map((item) => item.id), ["check-revised-integrity", "producer-approval"]);
  assert.equal(result.producerApprovalRequired, true);
});

test("invalid or orphan records cannot influence alignment", () => {
  const result = summarize({ ...fixture(), observations: [observation("task-a"), { ...observation("invalid"), evidenceStatus: "automated" }],
    progress: [progress("invalid"), { ...progress("task-a"), verifiedAt: null }],
    verifications: [comparison("invalid"), comparison("task-a")],
  });
  assert.deepEqual(result.comparisonTaskAlignment, counts(0, 0, 1));
  assert.equal(result.observationCount, 1);
});

test("private UI displays alignment only with complete non-blocked comparison analysis", () => {
  const source = readFileSync(new URL("../src/listening/ProducerIntelligencePanel.jsx", import.meta.url), "utf8");
  assert.match(source, /comparisonMode && guidance.analysisState === "complete" &&\s*!guidance.recordingIntegrityBlocked && summary.comparisonTaskAlignment/);
  for (const key of Object.keys(counts())) assert.ok(source.includes(`summary.comparisonTaskAlignment.${key}`));
  assert.match(source, /Neither changes the other/);
});
