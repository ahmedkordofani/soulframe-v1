import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

import {
  getReportEvidenceContext,
} from "../src/report/reportEvidenceContext.js";

import {
  isReportAnalysisComplete,
} from "../src/report/reportReadiness.js";

import {
  getV54OutputEvidenceStatus,
} from "../src/output/outputEvidenceStatus.js";

import {
  getWorkspaceProgressState,
  getWorkspaceAvailabilityLabel,
} from "../src/product/workspaceProgress.js";

const ready = Object.freeze({ status: "Ready" });

const states = [
  undefined,
  null,
  {},
  { status: "Queued" },
  { status: "Waiting" },
  { status: "Analyzing" },
  { status: "Error" },
  { status: "ready" },
  ready,
];

const modes = [
  "draft", "compare", undefined, null, "unknown",
];

test("Output agrees with shared readiness across analysis states", () => {
  for (const mode of modes) {
    for (const draft of states) {
      for (const revised of states) {
        const context = getReportEvidenceContext({
          reviewMode: mode,
          draftAudioAnalysis: draft,
          humanizedAudioAnalysis: revised,
        });

        const result = getV54OutputEvidenceStatus(
          mode, draft, revised
        );

        assert.equal(
          result.needsAnalysis,
          !context.analysisComplete
        );
      }
    }
  }
});

test("Output preserves established evidence labels", () => {
  const cases = [
    ["draft", null, null, "Preview only"],
    ["draft", null, ready, "Preview only"],
    ["draft", ready, null, "Draft analyzed"],
    ["compare", null, null, "Preview only"],
    ["compare", null, ready, "Preview only"],
    ["compare", ready, null, "Comparison incomplete"],
    ["compare", ready, ready, "Both versions analyzed"],
  ];

  for (const [mode, draft, revised, label] of cases) {
    assert.equal(
      getV54OutputEvidenceStatus(mode, draft, revised).label,
      label
    );
  }
});

test("completed Output evidence still requires producer approval", () => {
  for (const result of [
    getV54OutputEvidenceStatus("draft", ready, null),
    getV54OutputEvidenceStatus("compare", ready, ready),
  ]) {
    assert.equal(result.needsAnalysis, false);

    assert.match(
      result.description,
      /Listen through and approve the final files yourself/
    );

    assert.doesNotMatch(
      result.label,
      /client.ready|approved for delivery/i
    );
  }
});

test("Analyze progress follows evidence rather than stale tab flags", () => {
  for (const mode of modes) {
    for (const draft of states) {
      for (const revised of states) {
        for (const tabReady of [false, true]) {
          const expected = isReportAnalysisComplete(
            mode, draft, revised
          );

          const progress = getWorkspaceProgressState(
            { id: "analyze", ready: tabReady },
            "dashboard",
            mode,
            draft,
            revised
          );

          assert.equal(progress.completed, expected);

          assert.equal(
            progress.status,
            expected ? "Audio checked" : "Waiting"
          );
        }
      }
    }
  }
});

test("navigation never establishes analysis or delivery approval", () => {
  for (const id of ["report", "output", "advanced"]) {
    const tab = { id, ready: true };

    const current = getWorkspaceProgressState(
      tab, id, "compare", ready, ready
    );

    assert.equal(current.status, "Current");
    assert.equal(current.completed, false);

    const inactive = getWorkspaceProgressState(
      tab, "dashboard", "compare", ready, ready
    );

    assert.equal(inactive.completed, false);

    assert.equal(
      inactive.status,
      id === "advanced" ? "Optional" : "Available"
    );
  }

  const activeAnalyze = getWorkspaceProgressState(
    { id: "analyze", ready: true },
    "analyze",
    "compare",
    ready,
    null
  );

  assert.equal(activeAnalyze.status, "Current");
  assert.equal(activeAnalyze.completed, false);
});

test("dashboard Analyze availability follows the same evidence policy", () => {
  const source = readFileSync(
    new URL("../src/App.jsx", import.meta.url),
    "utf8"
  );

  const match = source.match(
    /^function buildV51DashboardShellState\([^\r\n]*\{[\s\S]*?^\}[ \t]*\r?$/m
  );

  assert.ok(match, "Dashboard shell builder not found");

  const buildShell = runInNewContext(
    `${match[0]}\nbuildV51DashboardShellState`,
    {
      defaultProjectSession: {},
      isReportAnalysisComplete,
      buildV50CleanDashboardPrioritySummary: () => ({
        headline: "Review",
        priorityCards: [{ label: "Quality" }],
        recommendedOutput: "Revision Checklist",
      }),
      buildV50TabbedWorkflowShell: () => ({
        disclosurePrinciple: "Review first",
      }),
    }
  );

  for (const mode of ["draft", "compare"]) {
    for (const draft of states) {
      for (const revised of states) {
        const shell = buildShell({}, mode, draft, revised);

        const analyze = shell.tabs.find(
          (tab) => tab.id === "analyze"
        );

        assert.ok(analyze);

        const expected = isReportAnalysisComplete(
          mode, draft, revised
        );

        assert.equal(analyze.ready, expected);

        assert.equal(
          getWorkspaceAvailabilityLabel(analyze),
          expected ? "Ready" : "Waiting"
        );

        for (const id of ["report", "output"]) {
          const tab = shell.tabs.find(
            (entry) => entry.id === id
          );

          assert.equal(
            getWorkspaceAvailabilityLabel(tab),
            "Available"
          );
        }
      }
    }
  }
});
