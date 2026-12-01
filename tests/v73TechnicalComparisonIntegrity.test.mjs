import test from "node:test";
import assert from "node:assert/strict";

import {
  buildBeforeAfterComparison,
} from "../src/analysis/audioAnalysis.js";

const metadata = {
  duration: 237,
};

const draft = {
  status: "Ready",
  peakDb: "-1.6 dB",
  clippingRisk: "Low",
  dynamics: "Moderate",
};

const revised = {
  status: "Ready",
  peakDb: "1.9 dB",
  clippingRisk: "High",
  dynamics: "Wide",
};

function compare(
  original = draft,
  edit = revised,
  originalMetadata = metadata,
  editMetadata = metadata
) {
  return buildBeforeAfterComparison(
    originalMetadata,
    editMetadata,
    original,
    edit
  );
}

function row(rows, label) {
  const result = rows.find((item) => item.label === label);
  assert.ok(result, label);
  return result;
}

test("known durations retain the existing comparison tolerance", () => {
  const matched = compare();

  assert.equal(
    row(matched, "Duration Change").verdict,
    "Nearly matched"
  );

  const changed = compare(
    draft,
    revised,
    metadata,
    { duration: 247 }
  );

  assert.equal(
    row(changed, "Duration Change").verdict,
    "Changed"
  );
});

test("unknown duration is never treated as matched", () => {
  for (const [before, after] of [
    [{}, metadata],
    [metadata, {}],
    [{ duration: NaN }, metadata],
    [{ duration: null }, { duration: null }],
  ]) {
    const result = row(
      compare(draft, revised, before, after),
      "Duration Change"
    );

    assert.equal(result.verdict, "Unknown");
    assert.equal(result.change, "Unknown");
  }
});

test("lower decoded peaks are changes rather than musical improvements", () => {
  const result = row(
    compare(revised, draft),
    "Peak / Headroom"
  );

  assert.equal(result.verdict, "Changed");
  assert.equal(result.change, "-3.5 dB");
});

test("higher decoded peaks retain the numerical difference", () => {
  const result = row(
    compare(),
    "Peak / Headroom"
  );

  assert.equal(result.verdict, "Changed");
  assert.equal(result.change, "+3.5 dB");
});

test("unavailable decoded peaks produce an unknown verdict", () => {
  const result = row(
    compare(
      { ...draft, peakDb: "Unknown" },
      revised
    ),
    "Peak / Headroom"
  );

  assert.equal(result.verdict, "Unknown");
});

test("clipping risk direction is explicitly qualified as estimated", () => {
  const risks = ["Low", "Medium", "High"];

  for (const [beforeIndex, before] of risks.entries()) {
    for (const [afterIndex, after] of risks.entries()) {
      const result = row(
        compare(
          { ...draft, clippingRisk: before },
          { ...revised, clippingRisk: after }
        ),
        "Clipping Risk"
      );

      const expected = afterIndex < beforeIndex
        ? "Lower estimated risk"
        : afterIndex > beforeIndex
          ? "Higher estimated risk"
          : "Unchanged";

      assert.equal(
        result.verdict,
        expected,
        `${before} -> ${after}`
      );
    }
  }
});

test("all valid dynamics transitions remain musically neutral", () => {
  const values = ["Compressed", "Moderate", "Wide"];

  for (const before of values) {
    for (const after of values) {
      const result = row(
        compare(
          { ...draft, dynamics: before },
          { ...revised, dynamics: after }
        ),
        "Dynamics"
      );

      assert.equal(
        result.verdict,
        before === after ? "Unchanged" : "Changed",
        `${before} -> ${after}`
      );
    }
  }
});

test("unknown categorical indicators are not treated as valid comparisons", () => {
  const rows = compare(
    {
      ...draft,
      dynamics: "Unknown",
      clippingRisk: "Unknown",
    },
    revised
  );

  assert.equal(
    row(rows, "Dynamics").verdict,
    "Unknown"
  );

  assert.equal(
    row(rows, "Clipping Risk").verdict,
    "Unknown"
  );
});

test("incomplete analysis cannot produce a technical comparison", () => {
  assert.deepEqual(
    compare(draft, { status: "Waiting" }),
    []
  );

  assert.deepEqual(
    compare(null, revised),
    []
  );

  assert.deepEqual(
    compare(draft, revised, null, metadata),
    []
  );
});
