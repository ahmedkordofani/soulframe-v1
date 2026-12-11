import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { getReportEvidenceContext } from "../src/report/reportEvidenceContext.js";

const source = readFileSync(
  new URL("../src/App.jsx", import.meta.url),
  "utf8"
).replace(/\r\n/g, "\n");

function extractFunction(name) {
  const pattern = new RegExp(
    `^function ${name}\\([^\\n]*\\) \\{[\\s\\S]*?^\\}`,
    "m"
  );

  const match = source.match(pattern);
  assert.ok(match, `Missing function: ${name}`);
  return match[0];
}

function evaluateFunction(name, dependencies = {}) {
  return new Function(
    ...Object.keys(dependencies),
    `${extractFunction(name)}\nreturn ${name};`
  )(...Object.values(dependencies));
}

const silent = {
  status: "Silent recording",
  peak: 0,
};

const ready = {
  status: "Ready",
  clippingRisk: "Low",
  dynamics: "Moderate",
  sampleRate: 44100,
  channels: 2,
};

const project = {
  projectName: "Integrity validation",
  projectOrigin: "project",
};

function contextFor(reviewMode, draft, revised = null) {
  return getReportEvidenceContext({
    projectSession: project,
    reviewMode,
    draftAudioAnalysis: draft,
    humanizedAudioAnalysis: revised,
  });
}

const cases = [
  ["silent draft", "draft", silent, null],
  ["silent original", "compare", silent, ready],
  ["silent revised", "compare", ready, silent],
  ["both silent", "compare", silent, silent],
];

const analyzeSummary = evaluateFunction(
  "buildV51AnalyzeWorkspaceSummary",
  {
    defaultProjectSession: project,
    getReportEvidenceContext,
    buildV42ReportContext: () => ({
      reportPath: "Technical review",
      genreFocus: "General music",
    }),
    buildV42ReportQualityGate: () => ({
      score: 50,
      label: "Recording integrity issue",
    }),
  }
);

const checklist = evaluateFunction("buildDeliveryChecklist");

const checklistText = evaluateFunction(
  "buildDeliveryChecklistText",
  {
    getSessionValue: (session, key) =>
      session[key] || "Client",
  }
);

const priorityPanel = extractFunction(
  "HumanizationPriorityPanel"
);

const priorityLogic = priorityPanel.split(
  "\n  return ("
)[0];

const evaluatePriority = new Function(
  "getReportEvidenceContext",
  "getHumanizationPriorityScore",
  "getHumanizationPriorityLabel",
  "getHumanizationPriorityNote",
  `${priorityLogic}
    return { priorityScore, priorityLabel, priorityNote };
  }
  return HumanizationPriorityPanel;`
)(
  getReportEvidenceContext,
  () => 57,
  (score) => score === null
    ? "Waiting for Audio"
    : "Medium Priority",
  () => "Normal review guidance"
);

const reportStatusExpression = extractFunction("ReportView")
  .match(/const evidenceStatus\s*=\s*([\s\S]*?);/);

assert.ok(reportStatusExpression);

const reportStatus = new Function(
  "evidenceContext",
  `return (${reportStatusExpression[1]});`
);

for (const [name, mode, draft, revised] of cases) {
  test(`${name}: Analyze identifies recording integrity`, () => {
    const result = analyzeSummary(
      project, mode, draft, revised
    );

    assert.equal(
      result.uploadState,
      "Recording integrity issue"
    );

    const upload = result.analysisCards.find(
      (card) => card.label === "Upload State"
    );

    const quality = result.analysisCards.find(
      (card) => card.label === "Quality Preview"
    );

    assert.match(upload.detail, /silent/i);
    assert.match(result.nextAnalyzeAction, /silent/i);
    assert.equal(quality.value, "Not assessed");
  });

  test(`${name}: report and priority withhold assessment`, () => {
    const context = contextFor(mode, draft, revised);

    assert.equal(
      reportStatus(context),
      "Recording integrity issue"
    );

    const priority = evaluatePriority({
      reviewMode: mode,
      draftAnalysis: draft,
      humanizedAnalysis: revised,
    });

    assert.equal(priority.priorityScore, null);
    assert.equal(priority.priorityLabel, "Silent recording");
    assert.match(priority.priorityNote, /silent/i);
    assert.match(priority.priorityNote, /withheld/i);
  });

  test(`${name}: checklist and export remain on hold`, () => {
    const context = contextFor(mode, draft, revised);
    const active = mode === "compare"
      ? revised || draft
      : draft;

    const items = checklist(active, mode, context);

    assert.deepEqual(
      items.map((item) => item.status),
      ["Recording Integrity", "On Hold", "Approval Required"]
    );

    const output = checklistText(project, items);

    assert.match(output, /silent/i);
    assert.match(output, /\[On Hold\]/);
    assert.match(output, /producer listening review/i);
    assert.doesNotMatch(output, /\[Passed\]/);
    assert.doesNotMatch(output, /Upload audio to generate/);
    assert.doesNotMatch(output, /Creative Check/);
  });
}

test("direct silent checklist cannot fall through to ordinary delivery checks", () => {
  const items = checklist(silent);
  assert.equal(items[0].status, "Recording Integrity");
  assert.equal(items[1].status, "On Hold");
});

test("missing audio retains the established waiting behaviour", () => {
  assert.equal(
    analyzeSummary(project, "draft", null, null).uploadState,
    "Waiting for draft"
  );

  assert.equal(
    reportStatus(contextFor("draft", null)),
    "Awaiting audio analysis"
  );

  assert.equal(checklist(null)[0].status, "Waiting");
});

test("normal draft and comparison recover without integrity blocking", () => {
  assert.equal(
    analyzeSummary(project, "draft", ready, null).uploadState,
    "Draft ready"
  );

  assert.equal(
    analyzeSummary(project, "compare", ready, ready).uploadState,
    "Both versions ready"
  );

  assert.equal(
    reportStatus(contextFor("compare", ready, ready)),
    "Technical analysis available"
  );

  assert.ok(checklist(ready).some(
    (item) => item.status === "Passed"
  ));

  const priority = evaluatePriority({
    reviewMode: "draft",
    draftAnalysis: ready,
    humanizedAnalysis: null,
  });

  assert.equal(priority.priorityScore, 57);
});

test("inactive revised silence does not block a valid draft review", () => {
  const context = contextFor("draft", ready, silent);

  assert.equal(context.recordingIntegrityBlocked, false);

  const priority = evaluatePriority({
    reviewMode: "draft",
    draftAnalysis: ready,
    humanizedAnalysis: silent,
  });

  assert.equal(priority.priorityScore, 57);

  assert.equal(
    reportStatus(context),
    "Technical analysis available"
  );
});

test("missing audio does not display a numerical priority placeholder", () => {
  const result = evaluatePriority({
    reviewMode: "draft",
    draftAnalysis: null,
    humanizedAnalysis: null,
  });

  assert.equal(result.priorityScore, null);
});

test("priority display renders unassessed state without a numeric denominator", () => {
  assert.ok(priorityPanel.includes(
    '{priorityScore === null ? "Not assessed" : `${priorityScore}/100`}'
  ));
});

test("checklist display, clipboard and download share integrity-aware items", () => {
  const panel = extractFunction("DeliveryChecklist");

  assert.match(
    panel,
    /getReportEvidenceContext\(\{/
  );

  assert.ok(panel.includes(
    "buildDeliveryChecklist(activeAnalysis, reviewMode, evidenceContext)"
  ));

  assert.equal(
    [...panel.matchAll(
      /buildDeliveryChecklistText\(projectSession, checklist\)/g
    )].length,
    2
  );

  assert.match(panel, /checklist\.map\(/);
});
