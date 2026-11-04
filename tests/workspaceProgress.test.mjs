import test from "node:test";
import assert from "node:assert/strict";
import { getWorkspaceProgressState, getWorkspaceAvailabilityLabel } from "../src/product/workspaceProgress.js";

const progress = (id, activeTab, mode, draft = null, edit = null, ready = false) =>
  getWorkspaceProgressState({ id, ready }, activeTab, mode, draft, edit);

const analyzed = { status: "Ready" };

test("navigation alone never completes Analyze", () => {
  for (const tab of ["report", "output"]) {
    const result = progress("analyze", tab, "draft");
    assert.equal(result.completed, false);
    assert.equal(result.status, "Waiting");
  }
});

test("a completed draft analysis marks Analyze complete", () => {
  const result = progress("analyze", "report", "draft", analyzed);
  assert.equal(result.completed, true);
  assert.equal(result.status, "Audio checked");
});

test("comparison needs both analyses", () => {
  const incomplete = progress("analyze", "report", "compare", analyzed);
  const complete = progress("analyze", "report", "compare", analyzed, analyzed);

  assert.equal(incomplete.completed, false);
  assert.equal(complete.completed, true);
  assert.equal(complete.status, "Audio checked");
});

test("the active workspace remains Current", () => {
  const result = progress("analyze", "analyze", "draft", analyzed);
  assert.equal(result.completed, true);
  assert.equal(result.status, "Current");
});

test("Report and Output are not completed by navigation", () => {
  for (const id of ["report", "output"]) {
    const result = progress(id, "output", "draft", analyzed);
    assert.equal(result.completed, false);
    assert.equal(result.status, id === "output" ? "Current" : "Available");
  }

  assert.equal(
    progress("advanced", "dashboard", "draft").status,
    "Optional"
  );
});
test("Report and Output remain available without claiming completed analysis", () => {
  for (const id of ["report", "output"]) {
    for (const ready of [true, false]) {
      assert.equal(getWorkspaceAvailabilityLabel({ id, ready }), "Available");
      assert.equal(
        getWorkspaceProgressState({ id, ready }, "dashboard", "draft", null, null).status,
        "Available"
      );
    }
  }

  assert.equal(getWorkspaceAvailabilityLabel({ id: "analyze", ready: false }), "Waiting");
  assert.equal(getWorkspaceAvailabilityLabel({ id: "dashboard", ready: true }), "Ready");
});