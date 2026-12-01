import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

import {
  getReportEvidenceContext,
} from "../src/report/reportEvidenceContext.js";

const source = readFileSync(
  new URL("../src/App.jsx", import.meta.url),
  "utf8"
);

const match = source.match(
  /^function ReportView\([^\r\n]*\{[\s\S]*?^\}/m
);

assert.ok(match);

const view = match[0];

const start = view.indexOf(
  "  const evidenceContext ="
);

const end = view.indexOf(
  "  const [copyStatus",
  start
);

assert.ok(start >= 0 && end > start);

const preamble = view.slice(start, end);

const demo = { projectOrigin: "demo" };
const project = { projectOrigin: "project" };
const ready = { status: "Ready" };
const report = { score: 84 };

function createHarness() {
  let state;
  let memoValue;
  let memoDependencies;

  const render = runInNewContext(
    `(props) => {
      const {
        report,
        reviewMode,
        projectSession,
        draftAudioMetadata,
        humanizedAudioMetadata,
        draftAudioAnalysis,
        humanizedAudioAnalysis,
      } = props;

      ${preamble}

      return {
        includeDemoContent,
        evidenceStatus,
        scoreLabel,
        clientUpdate,
        setClientUpdate,
      };
    }`,
    {
      getReportEvidenceContext,
      getScoreLabel: (score) => `Score ${score}`,

      buildClientUpdate: (_report, _tone, session, audio) =>
        `Fresh ${session.projectOrigin || "unknown"} ${audio.reviewMode}`,

      useMemo(factory, dependencies) {
        if (
          !memoDependencies ||
          dependencies.some(
            (value, index) =>
              !Object.is(value, memoDependencies[index])
          )
        ) {
          memoValue = factory();
          memoDependencies = dependencies;
        }

        return memoValue;
      },

      useState(initializer) {
        if (state === undefined) {
          state = initializer();
        }

        return [
          state,
          (next) => {
            state = next;
          },
        ];
      },
    }
  );

  return {
    render(overrides = {}) {
      return render({
        report,
        reviewMode: "draft",
        projectSession: project,
        draftAudioMetadata: null,
        humanizedAudioMetadata: null,
        draftAudioAnalysis: null,
        humanizedAudioAnalysis: null,
        ...overrides,
      });
    },
  };
}

test("production views exclude simulated score labels", () => {
  const current = createHarness().render();

  assert.equal(current.includeDemoContent, false);
  assert.equal(current.scoreLabel, null);

  assert.equal(
    current.evidenceStatus,
    "Awaiting audio analysis"
  );
});

test("explicit demos retain their illustrative assessment", () => {
  const current = createHarness().render({
    projectSession: demo,
  });

  assert.equal(current.includeDemoContent, true);
  assert.equal(current.scoreLabel, "Score 84");
});

test("audio context suppresses demo assessment", () => {
  const current = createHarness().render({
    projectSession: demo,
    draftAudioMetadata: { duration: 237 },
    draftAudioAnalysis: { status: "Queued" },
  });

  assert.equal(current.includeDemoContent, false);
  assert.equal(current.scoreLabel, null);
});

test("comparison status distinguishes partial and complete analysis", () => {
  const harness = createHarness();

  assert.equal(
    harness.render({
      reviewMode: "compare",
      draftAudioAnalysis: ready,
    }).evidenceStatus,
    "Technical comparison incomplete"
  );

  assert.equal(
    harness.render({
      reviewMode: "compare",
      draftAudioAnalysis: ready,
      humanizedAudioAnalysis: ready,
    }).evidenceStatus,
    "Technical analysis available"
  );
});

test("manual edits survive unchanged report context", () => {
  const harness = createHarness();

  harness.render().setClientUpdate("Manual update");

  assert.equal(
    harness.render().clientUpdate,
    "Manual update"
  );
});

test("project switches discard stale edits permanently", () => {
  const harness = createHarness();

  harness.render().setClientUpdate("PRIVATE_OLD_UPDATE");

  assert.equal(
    harness.render({
      projectSession: demo,
    }).clientUpdate,
    "Fresh demo draft"
  );

  assert.equal(
    harness.render().clientUpdate,
    "Fresh project draft"
  );
});

test("review mode changes discard stale edits", () => {
  const harness = createHarness();

  harness.render().setClientUpdate("STALE_DRAFT");

  assert.equal(
    harness.render({
      reviewMode: "compare",
    }).clientUpdate,
    "Fresh project compare"
  );

  assert.equal(
    harness.render().clientUpdate,
    "Fresh project draft"
  );
});

test("new audio analysis regenerates client updates", () => {
  const harness = createHarness();

  harness.render().setClientUpdate("STALE_AUDIO_UPDATE");

  const current = harness.render({
    draftAudioAnalysis: ready,
  });

  assert.equal(
    current.clientUpdate,
    "Fresh project draft"
  );

  assert.equal(
    current.evidenceStatus,
    "Technical analysis available"
  );
});

test("demo interface sections remain conditionally rendered", () => {
  assert.match(
    view,
    /includeDemoContent \? \(\s*<div><h2[^\n]*report\.summary/
  );

  assert.match(
    view,
    /includeDemoContent \? \(\s*<div[^\n]*Sample Verdict/
  );

  assert.match(
    view,
    /includeDemoContent \? \(\s*<>\s*<div[^\n]*\s*<p[^\n]*Sample Humanization Assessment/
  );

  assert.match(
    view,
    /includeDemoContent \? \(\s*<>\s*<Panel title=[^\n]*Sample Next-Pass Priorities[\s\S]*?report\.clientRisk[\s\S]*?<\/>\s*\) : null\}/
  );
});

test("production evidence tools and exports remain available", () => {
  for (const marker of [
    "AudioFactsSummary",
    "BeforeAfterComparisonSummary",
    "ProducerListeningReviewPanel",
    "ProducerBeforeAfterVerificationPanel",
    "HumanizationActionPlanPanel",
    "handleCopyFullReport",
    "handleDownloadFullReport",
    "handleCopyClientSafeSummary",
    "handleCopyClientUpdate",
    "handleDownloadClientUpdate",
  ]) {
    assert.ok(view.includes(marker), marker);
  }
});