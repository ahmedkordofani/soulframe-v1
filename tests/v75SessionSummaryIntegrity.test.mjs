import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import * as audio from "../src/analysis/audioAnalysis.js";

import {
  getReportEvidenceContext,
} from "../src/report/reportEvidenceContext.js";

const source = readFileSync(
  new URL("../src/App.jsx", import.meta.url),
  "utf8"
).replace(/\r\n/g, "\n");

function extract(name) {
  const pattern = new RegExp(
    "^function " + name + "\\([\\s\\S]*?^\\}(?=\\n|$)",
    "m"
  );

  const match = source.match(pattern);
  assert.ok(match, `Missing function: ${name}`);

  return match[0];
}

const dependencies = {
  ...audio,
  getReportEvidenceContext,
  useState: (initial) => [initial, () => {}],
};

const statusSource = extract(
  "getSessionSummaryExportStatus"
);

const summarySource = extract(
  "buildSessionSummaryText"
);

const cardSource = extract("SessionSummaryCard");

const rowsAnchor = "  const summaryRows = [";
const rowsStart = cardSource.indexOf(rowsAnchor);
const rowsEnd = cardSource.indexOf("\n  ];", rowsStart);

assert.ok(rowsStart >= 0);
assert.ok(rowsEnd > rowsStart);

// Execute the real summary card data preparation
// without requiring a JSX rendering environment.
const cardPreparation =
  cardSource.slice(0, rowsEnd + "\n  ];".length) +
  "\n  return summaryRows;\n}";

const builders = new Function(
  ...Object.keys(dependencies),
  [
    statusSource,
    summarySource,
    cardPreparation,
    "return { buildSessionSummaryText, SessionSummaryCard };",
  ].join("\n\n")
)(...Object.values(dependencies));

const projectSession = {
  projectName: "Controlled summary validation",
  projectOrigin: "project",
  clientName: "Test client",
};

const silent = {
  status: "Silent recording",
  peak: 0,
};

const ready = {
  status: "Ready",
  peak: 0.25,
  peakDb: "-12.0 dB",
  sampleRate: 44100,
  channels: 2,
  brightness: "Dark / Warm",
  textureStability: "Unstable / Busy",
  dynamics: "Moderate",
  clippingRisk: "Low",
};

function summary(mode, draft, revised = null) {
  return builders.buildSessionSummaryText(
    projectSession,
    draft,
    revised,
    mode,
    "Standard"
  );
}

function card(mode, draft, revised = null) {
  return Object.fromEntries(
    builders.SessionSummaryCard({
      projectSession,
      reviewMode: mode,
      draftAnalysis: draft,
      humanizedAnalysis: revised,
      selectedPreset: "Standard",
    }).map((row) => [row.label, row.value])
  );
}

const cases = [
  ["draft", silent, null, /original decoded recording is silent/i],
  ["compare", silent, ready, /original decoded recording is silent/i],
  ["compare", ready, silent, /revised decoded recording is silent/i],
  ["compare", silent, silent, /both decoded recordings are silent/i],
  ["compare", null, silent, /revised decoded recording is silent/i],
];

test("silent draft summary withholds overall heuristic scores", () => {
  const text = summary("draft", silent);

  assert.match(text, /Technical Readiness: Not assessed/);
  assert.match(text, /Humanization Priority: Not assessed/);
  assert.match(text, /source file/i);
  assert.match(text, /delivery preparation withheld/i);
  assert.doesNotMatch(text, /\d+\/100/);
});

test("silent comparisons identify the affected recording", () => {
  for (const [mode, draft, revised, expected] of cases) {
    const text = summary(mode, draft, revised);

    assert.match(text, expected);
    assert.match(text, /Technical Readiness: Not assessed/);
    assert.match(text, /Humanization Priority: Not assessed/);
    assert.doesNotMatch(text, /\d+\/100/);
  }
});

test("session summary card shares recording integrity protection", () => {
  for (const [mode, draft, revised, expected] of cases) {
    const rows = card(mode, draft, revised);

    assert.equal(rows["Technical Readiness"], "Not assessed");
    assert.equal(rows["Humanization Priority"], "Not assessed");
    assert.match(rows["Main Focus"], expected);
    assert.match(rows["Export Status"], /delivery preparation withheld/i);
  }
});

test("clipboard summary and on-screen summary agree", () => {
  for (const [mode, draft, revised] of cases) {
    const text = summary(mode, draft, revised);
    const rows = card(mode, draft, revised);

    for (const [label, value] of Object.entries(rows)) {
      assert.ok(
        text.includes(`${label}: ${value}`),
        `Summary mismatch: ${label}`
      );
    }
  }
});

test("ordinary recordings preserve heuristic scores and approval status", () => {
  const text = summary("compare", ready, ready);
  const rows = card("compare", ready, ready);

  assert.match(rows["Technical Readiness"], /^\d+\/100$/);
  assert.match(rows["Humanization Priority"], /\d+\/100/);
  assert.match(text, /producer approval required/i);
  assert.doesNotMatch(text, /Recording integrity issue/);
});

test("inactive revised silence does not block draft review", () => {
  const rows = card("draft", ready, silent);

  assert.match(rows["Technical Readiness"], /^\d+\/100$/);
  assert.match(rows["Export Status"], /producer approval required/i);
  assert.doesNotMatch(rows["Export Status"], /integrity issue/i);
});

test("missing audio remains distinct from measured silence", () => {
  const missing = card("draft", null);
  const partial = card("compare", ready, null);

  assert.equal(missing["Technical Readiness"], "Waiting");
  assert.equal(missing["Humanization Priority"], "Waiting");
  assert.equal(missing["Export Status"], "Awaiting technical analysis");

  assert.equal(partial["Export Status"], "Comparison incomplete");

  assert.doesNotMatch(
    summary("draft", null),
    /Recording integrity issue/
  );
});
