import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildProducerWorkflowGuidance as guide } from "../src/listening/producerWorkflowGuidance.js";

import { buildProducerHandoffCheckpoint as checkpoint } from "../src/output/producerHandoffCheckpoint.js";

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
const from = (overrides = {}) => checkpoint(guide({ ...fixture(), ...overrides }));
const count = (result, label) => result.metrics.find((item) => item.label === label)?.count;

test("handoff is absent for demo-only or non-producer guidance", () => {
  assert.equal(checkpoint(guide({ projectSession: { projectOrigin: "demo" } })), null);
  assert.equal(checkpoint({ ...guide(fixture()), audience: "client" }), null);
  assert.equal(checkpoint(null), null);
});

test("recording integrity takes precedence and suppresses all counts", () => {
  for (const overrides of [
    { draftAudioAnalysis: { status: "Silent recording" } },
    { humanizedAudioAnalysis: { status: "Silent recording" } },
  ]) {
    const result = from(overrides);
    assert.equal(result.status, "Recording integrity requires review");
    assert.deepEqual(result.metrics, []);
    assert.equal(result.producerApprovalRequired, true);
  }
});

test("incomplete technical analysis hides task and comparison counts", () => {
  for (const overrides of [{ draftAudioAnalysis: null }, { humanizedAudioAnalysis: null }]) {
    const result = from(overrides);
    assert.equal(result.status, "Technical analysis incomplete");
    assert.deepEqual(result.metrics, []);
  }
});

test("draft handoff shows recorded task counts but no comparison metrics", () => {
  const result = from({ reviewMode: "draft", progress: [] });
  assert.equal(result.status, "Producer review outstanding");
  assert.equal(count(result, "Recorded open tasks"), 1);
  assert.equal(result.metrics.length, 3);
});

test("no observations never implies that no issues exist", () => {
  const result = from({ observations: [], progress: [], verifications: [] });
  assert.equal(result.status, "Confirm listening observations");
  assert.match(result.detail, /does not mean/);
  assert.equal(result.producerApprovalRequired, true);
});

test("missing or stale listening evidence remains outstanding for verified tasks", () => {
  const missing = from({ verifications: [] });
  const stale = from({ revisedUrl: "" });
  assert.equal(count(missing, "Observations without a saved comparison"), 1);
  assert.equal(count(stale, "Saved comparisons not matched to current audio"), 1);
  for (const result of [missing, stale]) {
    assert.equal(result.status, "Producer review outstanding");
    assert.equal(count(result, "Recorded verified tasks"), 1);
  }
});

test("non-improved matched outcomes require review even for verified tasks", () => {
  for (const outcome of ["partially-improved", "unchanged", "worsened", "inconclusive"]) {
    const result = from({ verifications: [comparison("task-a", outcome)] });
    assert.equal(result.status, "Producer review outstanding");
    assert.equal(count(result, "Matched outcomes requiring review"), 1);
  }
});

test("improved matched evidence does not close open tasks or approve delivery", () => {
  const open = from({ progress: [] });
  const verified = from();
  assert.equal(open.status, "Producer review outstanding");
  assert.equal(count(open, "Recorded open tasks"), 1);
  assert.equal(verified.status, "Final producer check required");
  assert.equal(verified.producerApprovalRequired, true);
  assert.match(verified.note, /not bound to recording fingerprints/);
});

test("handoff returns allowlisted aggregate values without mutating or exposing private input", () => {
  const input = fixture();
  const before = JSON.stringify(input);
  const result = checkpoint(guide(input));
  assert.equal(JSON.stringify(input), before);
  assert.doesNotMatch(JSON.stringify(result), /PRIVATE_|private-draft|private-edit|blob:|sha256|a{64}|b{64}/);
  assert.equal(result.audience, "producer");
  assert.equal(checkpoint({ ...guide(input), summary: { ...guide(input).summary, observationCount: "PRIVATE_NOTE" } }), null);
});

test("private checkpoint is wired to delivery workspace separately from client export props", () => {
  const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
  const output = readFileSync(new URL("../src/output/OutputWorkspace.jsx", import.meta.url), "utf8");
  const binding = app.match(/handoffGuidance=\{buildProducerWorkflowGuidance\(\{([\s\S]*?)\}\)\}/)?.[1];
  assert.ok(binding);
  for (const key of ["observations: producerObservations", "progress: producerRevisionProgress", "verifications: producerBeforeAfterVerifications", "originalUrl: draftAudioUrl", "revisedUrl: humanizedAudioUrl", "draftAudioAnalysis", "humanizedAudioAnalysis"]) assert.ok(binding.includes(key), key);
  assert.match(output, /activeSection === "delivery"\s*\? buildProducerHandoffCheckpoint\(handoffGuidance\)/);
  assert.match(output, /aria-label="Private producer handoff checkpoint"/);
  assert.match(output, /Excluded from delivery exports/);
  assert.match(app, /deliveryText=\{buildV53ClientDeliveryExperienceText\(projectSession, reviewMode, draftAudioAnalysis, humanizedAudioAnalysis\)\}/);
  assert.doesNotMatch(output, /navigator\.clipboard|new Blob|downloadTextFile/);
});
