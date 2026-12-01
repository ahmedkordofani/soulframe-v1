import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

import {
  buildAudioFactRows,
} from "../src/analysis/audioAnalysis.js";

const source = readFileSync(
  new URL("../src/App.jsx", import.meta.url),
  "utf8"
);

const component = source.match(
  /^function AudioFactsSummary\([\s\S]*?^\}[ \t]*\r?$/m
);

assert.ok(component);

const renderStart = component[0].search(
  /\r?\n  return \(\r?\n/
);

assert.ok(renderStart > 0);

const preparation = component[0].slice(0, renderStart);

function prepare(overrides = {}, rowBuilder = buildAudioFactRows) {
  const build = runInNewContext(
    `${preparation}
      return { allRows, evidenceSections, recommendation };
    }
    AudioFactsSummary`,
    {
      buildAudioFactRows: rowBuilder,
      getAudioHealthRecommendation: () => "Test guidance",
    }
  );

  return build({
    draftMetadata: metadata,
    humanizedMetadata: metadata,
    draftAnalysis: draft,
    humanizedAnalysis: revised,
    reviewMode: "compare",
    ...overrides,
  });
}

const metadata = {
  duration: 237,
  size: 5567938,
};

const draft = {
  status: "Ready",
  peakDb: "-1.6 dB",
  clippingRisk: "Low",
  dynamics: "Moderate",
  sampleRate: 48000,
  channels: 2,
  brightness: "Dark / Warm",
  textureStability: "Unstable / Busy",
};

const revised = {
  ...draft,
  peakDb: "1.9 dB",
  clippingRisk: "High",
  dynamics: "Wide",
};

function section(result, id) {
  const item = result.evidenceSections.find(
    (entry) => entry.id === id
  );

  assert.ok(item, id);

  return item;
}

test("objective measurements are grouped separately", () => {
  const result = prepare();
  const measured = section(result, "measurement");

  assert.equal(
    measured.title,
    "Measured audio properties"
  );

  assert.ok(measured.rows.every(
    (row) => row.evidenceType === "measurement"
  ));

  for (const label of [
    "Draft Duration",
    "Edit Duration",
    "Draft Decoded Peak",
    "Edit Decoded Peak",
  ]) {
    assert.ok(
      measured.rows.some((row) => row.label === label),
      label
    );
  }

  assert.ok(!measured.rows.some(
    (row) => /Clipping Risk|Technical Readiness|Dynamics/.test(row.label)
  ));
});

test("heuristics are isolated and explicitly qualified", () => {
  const result = prepare();
  const indicators = section(result, "heuristic");

  assert.equal(
    indicators.title,
    "Signal-based indicators (heuristics)"
  );

  assert.ok(indicators.rows.every(
    (row) => row.evidenceType === "heuristic"
  ));

  assert.match(
    indicators.description,
    /do not establish musical quality, authenticity or delivery approval/
  );

  for (const label of [
    "Draft Clipping Risk",
    "Edit Clipping Risk",
    "Draft Technical Readiness",
    "Edit Technical Readiness",
    "Edit Dynamics",
  ]) {
    assert.ok(
      indicators.rows.some((row) => row.label === label),
      label
    );
  }
});

test("pending and failed analysis appear in the status section", () => {
  const result = prepare({
    draftAnalysis: { status: "Waiting" },
    humanizedAnalysis: { status: "Error" },
  });

  const statuses = section(result, "status");

  assert.ok(statuses.rows.some(
    (row) => row.label === "Draft Analysis" &&
      row.value === "Waiting"
  ));

  assert.ok(statuses.rows.some(
    (row) => row.label === "Edit Analysis" &&
      row.value === "Error"
  ));

  assert.ok(!result.evidenceSections.some(
    (entry) => entry.id === "heuristic"
  ));
});

test("unknown evidence types cannot enter measured audio properties", () => {
  const result = prepare(
    { reviewMode: "draft" },
    () => [
      {
        label: "Known measurement",
        value: "123",
        evidenceType: "measurement",
      },
      {
        label: "Unknown classification",
        value: "Example",
        evidenceType: "unexpected",
      },
      {
        label: "Missing classification",
        value: "Example",
      },
    ]
  );

  const measured = section(result, "measurement");
  const unknown = section(result, "unclassified");

  assert.equal(measured.rows.length, 1);
  assert.equal(unknown.rows.length, 2);

  assert.match(
    unknown.description,
    /Do not interpret these entries as verified measurements/
  );
});

test("draft mode excludes retained revised recording evidence", () => {
  const result = prepare({ reviewMode: "draft" });

  assert.ok(result.allRows.length > 0);

  assert.ok(result.allRows.every(
    (row) => row.label.startsWith("Draft ")
  ));
});

test("empty projects do not render fabricated evidence sections", () => {
  const result = prepare({
    draftMetadata: null,
    humanizedMetadata: null,
    draftAnalysis: null,
    humanizedAnalysis: null,
  });

  assert.equal(result, null);
});

test("screen-specific source and stereo options remain enabled", () => {
  const calls = [];

  const result = prepare(
    {
      draftAnalysis: {
        ...draft,
        sourceWav: {
          sampleRate: 44100,
          bitDepth: 16,
          channels: 2,
          encoding: "PCM",
        },
        sourcePcm16Peak: { peakDb: -1.25 },
      },
    },
    (...args) => {
      calls.push(args[3]);
      return buildAudioFactRows(...args);
    }
  );

  assert.equal(calls.length, 2);

  for (const options of calls) {
    assert.equal(options.includeStereoBalance, true);
    assert.equal(options.includeStereoCorrelation, true);
    assert.equal(options.includeSourceWav, true);
    assert.equal(options.includeEvidenceClassification, true);
  }

  const measured = section(result, "measurement");

  for (const [label, value] of [
    ["Draft Source WAV Sample Rate", "44100 Hz"],
    ["Draft Decoded Analysis Sample Rate", "48000 Hz"],
    ["Draft Source PCM16 Sample Peak", "-1.25 dBFS"],
  ]) {
    assert.ok(measured.rows.some(
      (row) => row.label === label && row.value === value
    ), label);
  }
});

test("the visible report renders classified sections and qualified deltas", () => {
  const text = component[0];

  assert.match(text, />Audio Evidence<\/h2>/);
  assert.match(text, /evidenceSections\.map\(/);
  assert.match(text, /section\.rows\.map\(/);
  assert.doesNotMatch(text, /allRows\.map\(/);

  assert.match(
    text,
    /Technical review guidance \(heuristic\)/
  );

  assert.match(
    text,
    /Source WAV format comes from the original file header/
  );

  assert.match(
    text,
    /Stereo correlation measures the full-file zero-lag/
  );

  assert.match(
    text,
    /Stereo balance compares channel RMS energy/
  );

  const delta = source.match(
    /^function HumanizationDeltaPanel\([\s\S]*?^\}[ \t]*\r?$/m
  );

  assert.ok(delta);

  assert.match(
    delta[0],
    />Before \/ After Technical Indicator Changes<\/h2>/
  );

  assert.match(
    delta[0],
    /These changes do not establish musical improvement/
  );
});
