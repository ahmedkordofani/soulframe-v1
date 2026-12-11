import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import * as audio from "../src/analysis/audioAnalysis.js";
import { getReportEvidenceContext } from "../src/report/reportEvidenceContext.js";

const source = readFileSync(
  new URL("../src/App.jsx", import.meta.url),
  "utf8"
).replace(/\r\n/g, "\n");

function extract(name) {
  const expression = new RegExp(
    "^function " + name + "\\([\\s\\S]*?^\\}(?=\\n|$)",
    "m"
  );

  const match = source.match(expression);

  assert.ok(match, `Missing function: ${name}`);

  return match[0];
}

const names = [
  "makeClientSafeAction",
  "buildClientUpdate",
  "buildFullReportText",
  "buildEvidenceAwareClientSafeSummaryText",
  "getSessionSummaryExportStatus",
];

const dependencies = {
  ...audio,
  getReportEvidenceContext,
  getSessionValue: (session, key) =>
    session?.[key] || "Not specified",
};

const builders = new Function(
  ...Object.keys(dependencies),
  names.map(extract).join("\n\n") +
    "\nreturn {" + names.join(",") + "};"
)(...Object.values(dependencies));

const projectSession = {
  projectOrigin: "project",
  projectName: "Controlled silence test",
  clientName: "Test client",
};

const silent = {
  status: "Silent recording",
  peak: 0,
  peakDb: "-∞ dB",
  sampleRate: 44100,
  channels: 2,
};

const ready = {
  status: "Ready",
  peak: 0.25,
  peakDb: "-12.0 dB",
  sampleRate: 44100,
  channels: 2,
  clippingRisk: "Low",
  dynamics: "Moderate",
  brightness: "Dark / Warm",
  textureStability: "Moderate Movement",
};

function reportArgs(
  reviewMode,
  original,
  revised = null,
  reportTone = "client"
) {
  return {
    report: null,
    projectSession,
    reviewMode,
    draftAudioMetadata: null,
    humanizedAudioMetadata: null,
    draftAudioAnalysis: original,
    humanizedAudioAnalysis: revised,
    clientUpdate: "",
    reportTone,
  };
}

test("silent source action has explicit safe client wording", () => {
  const action = builders.makeClientSafeAction({
    action: "Check the source recording",
    priority: "Review",
    detail: "Private producer text",
  });

  assert.equal(action.action, "Check the source recording");
  assert.match(action.detail, /silent/i);
  assert.match(action.detail, /export settings/i);
  assert.doesNotMatch(action.detail, /Private producer text/);
});

test("full reports preserve evidence and withhold silent assessment", () => {
  for (const tone of ["producer", "client"]) {
    const text = builders.buildFullReportText(
      reportArgs("draft", silent, null, tone)
    );

    assert.match(text, /REAL AUDIO FACTS - MEASUREMENTS/);
    assert.match(text, /44100 Hz/);
    assert.match(text, /RECORDING INTEGRITY REVIEW/);
    assert.match(text, /delivery preparation are withheld/i);
    assert.match(text, /check the source recording/i);
    assert.match(text, /producer.*approval/i);

    assert.doesNotMatch(
      text,
      /HUMANIZATION REVIEW PRIORITY \(HEURISTIC\)/
    );

    assert.doesNotMatch(
      text,
      /Technical audio analysis is pending/
    );
  }
});

test("full comparison report identifies either silent recording", () => {
  const cases = [
    [silent, ready, /original decoded recording is silent/i],
    [ready, silent, /revised decoded recording is silent/i],
    [silent, silent, /both decoded recordings are silent/i],
  ];

  for (const [original, revised, expected] of cases) {
    const text = builders.buildFullReportText(
      reportArgs("compare", original, revised)
    );

    assert.match(text, expected);
    assert.match(text, /comparison withheld/i);

    assert.doesNotMatch(
      text,
      /BEFORE \/ AFTER TECHNICAL INDICATOR CHANGES/
    );

    assert.doesNotMatch(
      text,
      /HUMANIZATION REVIEW PRIORITY \(HEURISTIC\)/
    );
  }
});

test("client summary prioritizes integrity rather than heuristic scores", () => {
  const cases = [
    ["draft", silent, null],
    ["compare", silent, ready],
    ["compare", ready, silent],
    ["compare", silent, silent],
  ];

  for (const [mode, original, revised] of cases) {
    const text = builders.buildEvidenceAwareClientSafeSummaryText(
      reportArgs(mode, original, revised)
    );

    assert.match(text, /recording integrity issue/i);
    assert.match(text, /silent/i);
    assert.match(text, /delivery preparation are withheld/i);
    assert.match(text, /producer.*approval/i);
    assert.doesNotMatch(text, /\d+\/100/);
    assert.doesNotMatch(text, /Awaiting completed audio analysis/);
  }
});

test("all client update tones withhold assessment for silence", () => {
  for (const tone of ["short", "balanced", "detailed"]) {
    const text = builders.buildClientUpdate(
      null,
      tone,
      projectSession,
      {
        reviewMode: "compare",
        draftAnalysis: ready,
        humanizedAnalysis: silent,
      }
    );

    assert.match(text, /revised decoded recording is silent/i);
    assert.match(text, /withheld/i);
    assert.match(text, /approval/i);
    assert.doesNotMatch(text, /\d+\/100/);
    assert.doesNotMatch(
      text,
      /Both recordings have completed technical analysis/
    );
  }
});

test("session export status distinguishes silence from waiting", () => {
  assert.equal(
    builders.getSessionSummaryExportStatus(
      "draft", silent, null
    ),
    "Recording integrity issue; delivery preparation withheld"
  );

  assert.equal(
    builders.getSessionSummaryExportStatus(
      "compare", ready, silent
    ),
    "Recording integrity issue; delivery preparation withheld"
  );

  assert.equal(
    builders.getSessionSummaryExportStatus(
      "draft", null, null
    ),
    "Awaiting technical analysis"
  );

  assert.equal(
    builders.getSessionSummaryExportStatus(
      "compare", ready, null
    ),
    "Comparison incomplete"
  );

  assert.equal(
    builders.getSessionSummaryExportStatus(
      "draft", ready, silent
    ),
    "Technical analysis complete; producer approval required"
  );
});

test("health check explicitly identifies silent recording status", () => {
  const component = extract("AudioHealthCheck");

  assert.match(
    component,
    /analysis\.status === "Silent recording"\s*\?\s*"Silent recording"/
  );
});
