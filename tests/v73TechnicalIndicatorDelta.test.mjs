import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  getHumanizationDelta,
  getHumanizationPriorityScore,
  getTechnicalReadinessScore,
} from "../src/analysis/audioAnalysis.js";

const flagged = {
  status: "Ready",
  brightness: "Bright / Potentially Harsh",
  textureStability: "Unstable / Busy",
  clippingRisk: "High",
  dynamics: "Compressed",
  sampleRate: 48000,
  channels: 2,
};

const stable = {
  status: "Ready",
  brightness: "Balanced",
  textureStability: "Stable",
  clippingRisk: "Low",
  dynamics: "Moderate",
  sampleRate: 48000,
  channels: 2,
};

function find(rows, label) {
  const item = rows.find((entry) => entry.label === label);
  assert.ok(item, label);
  return item;
}

test("lower priority is not classified as musical improvement", () => {
  const rows = getHumanizationDelta(flagged, stable);
  const item = find(rows, "Humanization Priority");

  assert.equal(item.status, "Lower review priority");
  assert.match(item.note, /signal-based review heuristic/);
  assert.match(item.note, /not a measure of musical improvement/);
});

test("higher priority does not establish musical deterioration", () => {
  const rows = getHumanizationDelta(stable, flagged);

  assert.equal(
    find(rows, "Humanization Priority").status,
    "Higher review priority"
  );
});

test("technical readiness changes remain heuristic", () => {
  const higher = find(
    getHumanizationDelta(flagged, stable),
    "Technical Readiness"
  );

  const lower = find(
    getHumanizationDelta(stable, flagged),
    "Technical Readiness"
  );

  assert.equal(higher.status, "Higher heuristic score");
  assert.equal(lower.status, "Lower heuristic score");

  assert.match(
    higher.note,
    /does not establish delivery approval or musical quality/
  );
});

test("existing numerical score calculations are preserved in the delta", () => {
  const rows = getHumanizationDelta(flagged, stable);

  assert.ok(
    find(rows, "Humanization Priority").note.includes(
      `${getHumanizationPriorityScore(flagged)}/100 to ${getHumanizationPriorityScore(stable)}/100`
    )
  );

  assert.ok(
    find(rows, "Technical Readiness").note.includes(
      `${getTechnicalReadinessScore(flagged)}/100 to ${getTechnicalReadinessScore(stable)}/100`
    )
  );
});

test("unchanged recordings do not imply musical improvement", () => {
  const rows = getHumanizationDelta(stable, stable);

  assert.equal(rows.length, 2);
  assert.ok(rows.every((item) => item.status === "Unchanged"));
});

test("all clipping risk transitions use qualified directional labels", () => {
  const risks = ["Low", "Medium", "High"];

  for (const [i, before] of risks.entries()) {
    for (const [j, after] of risks.entries()) {
      if (before === after) continue;

      const rows = getHumanizationDelta(
        { ...stable, clippingRisk: before },
        { ...stable, clippingRisk: after }
      );

      const item = find(rows, "Headroom / Clipping Risk");

      assert.equal(
        item.status,
        j < i
          ? "Lower estimated risk"
          : "Higher estimated risk"
      );

      assert.match(
        item.note,
        /Confirm source integrity and audible distortion separately/
      );
    }
  }
});

test("unrecognized clipping and dynamics categories remain unknown", () => {
  const rows = getHumanizationDelta(
    stable,
    {
      ...stable,
      clippingRisk: "Unknown",
      dynamics: "Unknown",
    }
  );

  assert.equal(
    find(rows, "Headroom / Clipping Risk").status,
    "Unknown"
  );

  assert.equal(
    find(rows, "Dynamic Feel").status,
    "Unknown"
  );
});

test("wider and narrower dynamics are not inherently better", () => {
  for (const before of ["Compressed", "Moderate", "Wide"]) {
    for (const after of ["Compressed", "Moderate", "Wide"]) {
      if (before === after) continue;

      const rows = getHumanizationDelta(
        { ...stable, dynamics: before },
        { ...stable, dynamics: after }
      );

      const item = find(rows, "Dynamic Feel");

      assert.equal(
        item.status,
        after === "Compressed" ? "Needs Review" : "Changed"
      );

      assert.match(item.note, /not inherently better/);
    }
  }
});

test("brightness and texture indicators remain listening prompts", () => {
  const rows = getHumanizationDelta(flagged, stable);

  assert.equal(
    find(rows, "Brightness Profile").status,
    "Changed"
  );

  assert.match(
    find(rows, "Brightness Profile").note,
    /by listening/
  );

  assert.equal(
    find(rows, "Texture Stability").status,
    "Changed"
  );

  assert.match(
    find(rows, "Texture Stability").note,
    /does not establish AI origin or arrangement quality/
  );
});

test("technical deltas never assign a verified improvement verdict", () => {
  for (const [before, after] of [
    [flagged, stable],
    [stable, flagged],
    [stable, stable],
  ]) {
    const rows = getHumanizationDelta(before, after);

    assert.ok(rows.every(
      (item) => item.status !== "Improved"
    ));
  }
});

test("incomplete analysis leaves the technical delta pending", () => {
  for (const [before, after] of [
    [null, stable],
    [stable, null],
    [stable, { status: "Waiting" }],
    [{ status: "Error" }, stable],
  ]) {
    const rows = getHumanizationDelta(before, after);

    assert.equal(rows.length, 1);
    assert.equal(rows[0].status, "Waiting");
  }
});

test("browser self-test checks directional technical indicators", () => {
  const source = readFileSync(
    new URL("../src/App.jsx", import.meta.url),
    "utf8"
  );

  assert.ok(source.includes(
    '.some((item) => ["Lower review priority", "Higher heuristic score", "Lower estimated risk"].includes(item.status))'
  ));
});
