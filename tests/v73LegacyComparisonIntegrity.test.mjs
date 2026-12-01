import test from "node:test";
import assert from "node:assert/strict";

import {
  buildV42BeforeAfterExplanation,
  buildV42BeforeAfterExplanationText,
} from "../src/report/reportBuilders.js";

import {
  getHumanizationPriorityScore,
} from "../src/analysis/audioAnalysis.js";

const flagged = {
  status: "Ready",
  brightness: "Bright / Potentially Harsh",
  textureStability: "Unstable / Busy",
  dynamics: "Compressed",
  clippingRisk: "High",
  sampleRate: 48000,
  channels: 2,
};

const stable = {
  status: "Ready",
  brightness: "Balanced",
  textureStability: "Stable",
  dynamics: "Moderate",
  clippingRisk: "Low",
  sampleRate: 48000,
  channels: 2,
};

test("reduced priority is described as a heuristic change", () => {
  const result = buildV42BeforeAfterExplanation(
    flagged,
    stable
  );

  assert.equal(
    result.improvementLabel,
    "Lower review priority"
  );

  assert.ok(result.priorityChange.includes(
    `${getHumanizationPriorityScore(flagged)}/100`
  ));

  assert.ok(result.priorityChange.includes(
    `${getHumanizationPriorityScore(stable)}/100`
  ));

  assert.match(result.priorityChange, /heuristic/);
  assert.match(result.clientSafeLine, /not musical quality assessments/);
  assert.match(result.clientSafeLine, /producer confirmation by ear/);
  assert.match(result.clientSafeLine, /Producer approval is required/);
});

test("increased priority does not establish musical deterioration", () => {
  const result = buildV42BeforeAfterExplanation(
    stable,
    flagged
  );

  assert.equal(
    result.improvementLabel,
    "Higher review priority"
  );

  assert.doesNotMatch(
    JSON.stringify(result),
    /Needs another pass|musical deterioration/
  );

  assert.match(
    result.producerFocus.join(" "),
    /Higher estimated clipping risk/
  );
});

test("unchanged indicators do not establish identical musical results", () => {
  const result = buildV42BeforeAfterExplanation(
    stable,
    stable
  );

  assert.equal(
    result.improvementLabel,
    "Unchanged review priority"
  );

  assert.match(
    result.mainExplanation,
    /does not establish that the recordings sound identical/
  );

  assert.match(result.clientSafeLine, /Producer approval is required/);
});

test("legacy categorical comparisons remain neutral in both directions", () => {
  for (const [before, after] of [
    [flagged, stable],
    [stable, flagged],
  ]) {
    const result = buildV42BeforeAfterExplanation(
      before,
      after
    );

    const focus = result.producerFocus.join(" ");

    assert.match(focus, /Brightness indicator changed/);
    assert.match(focus, /Texture indicator changed/);
    assert.match(focus, /Dynamics indicator changed/);
    assert.match(focus, /not inherently better/);

    assert.doesNotMatch(
      focus,
      /more natural|more stable and intentional|appears cleaner/
    );
  }

  const unknown = buildV42BeforeAfterExplanation(
    stable,
    {
      ...flagged,
      clippingRisk: "Unknown",
    }
  );

  assert.match(
    unknown.producerFocus.join(" "),
    /an indicator is unknown/
  );
});

test("missing or incomplete analysis cannot produce a comparison verdict", () => {
  for (const [before, after, expected] of [
    [null, null, "Waiting"],
    [null, { status: "Error" }, "Waiting"],
    [stable, null, "Comparison incomplete"],
    [null, stable, "Comparison incomplete"],
    [stable, { status: "Waiting" }, "Comparison incomplete"],
  ]) {
    const result = buildV42BeforeAfterExplanation(
      before,
      after
    );

    assert.equal(result.improvementLabel, expected);

    assert.match(
      result.clientSafeLine,
      /Producer approval is required/
    );

    assert.doesNotMatch(
      result.clientSafeLine,
      /I will|has been reviewed|ready for delivery/
    );
  }
});

test("legacy text exports retain evidence boundaries and privacy", () => {
  const text = buildV42BeforeAfterExplanationText(
    {
      ...flagged,
      producerNotes: "PRIVATE_PRODUCER_NOTE",
      sha256: "a".repeat(64),
    },
    {
      ...stable,
      fileName: "PRIVATE_RECORDING.wav",
    }
  );

  assert.match(text, /Result: Lower review priority/);
  assert.match(text, /signal-based heuristics/);
  assert.match(text, /producer confirmation by ear/);
  assert.match(text, /Producer approval is required/);

  assert.doesNotMatch(
    text,
    /Result: Improved|PRIVATE_|sha256|a{64}/
  );
});
