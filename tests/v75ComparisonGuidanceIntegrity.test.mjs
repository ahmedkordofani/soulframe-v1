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
  const pattern = new RegExp(
    "^function " + name + "\\([\\s\\S]*?^\\}(?=\\n|$)",
    "m"
  );

  const match = source.match(pattern);

  assert.ok(match, `Missing function: ${name}`);

  return match[0];
}

const session = {
  projectName: "V7.5 Comparison Integrity",
  clientName: "Test client",
  producerNotes: "PRIVATE_PRODUCER_NOTE",
};

const names = [
  "makeClientSafeAction",
  "buildRecordingIntegrityReviewNote",
  "buildActionPlanForTone",
  "buildClientActionPlanText",
];

const dependencies = {
  ...audio,
  getReportEvidenceContext,
  getSessionValue: (project, key) =>
    project?.[key] || "Not specified",
};

const builders = new Function(
  ...Object.keys(dependencies),
  names.map(extract).join("\n\n") +
    "\nreturn {" + names.join(",") + "};"
)(...Object.values(dependencies));

function evaluatePanel(name, boundary, returnValue, extra = {}) {
  const component = extract(name);
  const end = component.indexOf(boundary);

  assert.ok(end > 0, `Missing evaluation boundary: ${name}`);

  const bindings = {
    ...dependencies,
    ...builders,
    ...extra,
  };

  return new Function(
    ...Object.keys(bindings),
    component.slice(0, end) +
      `\nreturn ${returnValue};\n}\nreturn ${name};`
  )(...Object.values(bindings));
}

const artifactPanel = evaluatePanel(
  "ArtifactCluePanel",
  "\n  return (",
  "clues"
);

const listeningPanel = evaluatePanel(
  "ListeningFocusPanel",
  "\n  return (",
  "focusItems"
);

const sectionPanel = evaluatePanel(
  "SectionReviewNotesPanel",
  "\n  return (",
  "sectionNotes"
);

const comparisonPanel = evaluatePanel(
  "BeforeAfterComparisonSummary",
  "\n  if (!comparisonRows.length)",
  "{ comparisonRows, comparisonFallback }"
);

function actionHarness() {
  const copied = [];
  const downloaded = [];

  const panel = evaluatePanel(
    "HumanizationActionPlanPanel",
    "\n  return (",
    "{ actions, handleCopyClientActionPlan, handleDownloadClientActionPlan }",
    {
      useState: (value) => [value, () => {}],
      defaultProjectSession: session,
      makeSafeFileName: (value) => value,
      navigator: {
        clipboard: {
          async writeText(value) {
            copied.push(value);
          },
        },
      },
      window: {
        setTimeout() {},
      },
      downloadTextFile: (_name, text) => {
        downloaded.push(text);
        return true;
      },
    }
  );

  return { panel, copied, downloaded };
}

const ready = {
  status: "Ready",
  peak: 0.98,
  peakDb: "-0.2 dB",
  clippingRisk: "Medium",
  dynamics: "Wide",
  brightness: "Dark / Warm",
  textureStability: "Unstable / Busy",
  sampleRate: 44100,
  channels: 2,
};

const silent = {
  status: "Silent recording",
  peak: 0,
  peakDb: "-Infinity dB",
  sampleRate: 44100,
  channels: 2,
  producerNotes: "PRIVATE_AUDIO_NOTE",
};

const metadata = { duration: 237 };

function props(reviewMode, draftAnalysis, humanizedAnalysis) {
  return {
    reviewMode,
    draftAnalysis,
    humanizedAnalysis,
    draftMetadata: draftAnalysis ? metadata : null,
    humanizedMetadata: humanizedAnalysis ? metadata : null,
    projectSession: session,
  };
}

const blocked = [
  ["silent draft", "draft", silent, null, /original decoded recording is silent/i],
  ["silent original", "compare", silent, ready, /original decoded recording is silent/i],
  ["silent revised", "compare", ready, silent, /revised decoded recording is silent/i],
  ["both silent", "compare", silent, silent, /both decoded recordings are silent/i],
];

for (const [name, mode, draft, edit, expected] of blocked) {
  test(`${name}: project guidance uses recording integrity`, () => {
    const input = props(mode, draft, edit);

    const clues = artifactPanel(input);
    const focus = listeningPanel(input);
    const sections = sectionPanel(input);

    assert.equal(clues.length, 1);
    assert.equal(focus.length, 1);
    assert.equal(sections.length, 1);

    assert.equal(clues[0].title, "Recording integrity issue");
    assert.equal(sections[0].section, "Recording integrity");

    for (const note of [
      clues[0].note,
      focus[0],
      sections[0].note,
    ]) {
      assert.match(note, expected);
      assert.match(note, /withheld/i);
      assert.match(note, /producer.*approval/i);
      assert.doesNotMatch(note, /PRIVATE_/);
    }

    const comparison = comparisonPanel(input);

    if (mode === "compare") {
      assert.equal(comparison.comparisonRows.length, 0);
      assert.match(comparison.comparisonFallback, /comparison withheld/i);
      assert.match(comparison.comparisonFallback, expected);
    } else {
      assert.equal(comparison, null);
    }
  });

  test(`${name}: both action plan audiences respect integrity`, () => {
    const { panel } = actionHarness();

    for (const reportTone of ["producer", "client"]) {
      const result = panel({
        ...props(mode, draft, edit),
        reportTone,
      });

      assert.equal(result.actions.length, 1);
      assert.equal(result.actions[0].priority, "Review");
      assert.equal(
        result.actions[0].action,
        "Check the source recording"
      );

      assert.match(result.actions[0].detail, expected);
      assert.match(result.actions[0].detail, /withheld/i);
      assert.match(result.actions[0].detail, /producer.*approval/i);

      assert.doesNotMatch(
        JSON.stringify(result.actions),
        /PRIVATE_/
      );
    }
  });

  test(`${name}: clipboard and download use the same safe plan`, async () => {
    const { panel, copied, downloaded } = actionHarness();

    const result = panel({
      ...props(mode, draft, edit),
      reportTone: "producer",
    });

    await result.handleCopyClientActionPlan();
    result.handleDownloadClientActionPlan();

    assert.equal(copied.length, 1);
    assert.equal(downloaded.length, 1);
    assert.equal(copied[0], downloaded[0]);

    assert.match(copied[0], /SOULFRAME CLIENT ACTION PLAN/);
    assert.match(copied[0], expected);
    assert.match(copied[0], /withheld/i);
    assert.match(copied[0], /producer.*approval/i);

    assert.doesNotMatch(
      copied[0],
      /PRIVATE_|Tighten the arrangement texture|Prepare a cleaner export balance|Stabilize generated texture/
    );
  });
}

test("valid comparisons restore ordinary project guidance", () => {
  const input = props("compare", ready, ready);

  assert.deepEqual(
    artifactPanel(input),
    audio.buildArtifactClues(ready)
  );

  assert.deepEqual(
    listeningPanel(input),
    audio.buildListeningFocusItems(ready)
  );

  assert.deepEqual(
    sectionPanel(input),
    audio.buildSectionReviewNotes(ready)
  );

  assert.equal(comparisonPanel(input).comparisonRows.length, 4);

  const { panel } = actionHarness();

  assert.deepEqual(
    panel({ ...input, reportTone: "producer" }).actions,
    audio.buildHumanizationActionPlan(ready)
  );
});

test("inactive revised silence does not block a valid draft", () => {
  const input = props("draft", ready, silent);
  const { panel } = actionHarness();

  assert.deepEqual(
    artifactPanel(input),
    audio.buildArtifactClues(ready)
  );

  assert.deepEqual(
    sectionPanel(input),
    audio.buildSectionReviewNotes(ready)
  );

  assert.deepEqual(
    panel({ ...input, reportTone: "producer" }).actions,
    audio.buildHumanizationActionPlan(ready)
  );

  assert.equal(comparisonPanel(input), null);
});

test("missing recordings and pending analysis remain distinct", () => {
  const missing = comparisonPanel(
    props("compare", ready, null)
  );

  assert.match(missing.comparisonFallback, /upload both/i);

  const pending = comparisonPanel(
    props("compare", ready, { status: "Analyzing audio..." })
  );

  assert.match(pending.comparisonFallback, /complete technical analysis/i);
  assert.doesNotMatch(pending.comparisonFallback, /silent|withheld/i);

  const { panel } = actionHarness();

  assert.equal(
    panel(props("draft", null, null)).actions[0].action,
    "Upload audio"
  );
});

test("normal client exports retain their sanitization boundary", async () => {
  const { panel, copied, downloaded } = actionHarness();

  const result = panel({
    ...props("compare", ready, ready),
    reportTone: "client",
  });

  assert.ok(result.actions.some(
    (item) => item.action === "Tighten the arrangement texture"
  ));

  await result.handleCopyClientActionPlan();
  result.handleDownloadClientActionPlan();

  assert.equal(copied[0], downloaded[0]);
  assert.match(copied[0], /Prepare a cleaner export balance/);
  assert.doesNotMatch(copied[0], /PRIVATE_|Stabilize generated texture/);
});
