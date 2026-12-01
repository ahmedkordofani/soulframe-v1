import test from "node:test";
import assert from "node:assert/strict";

import {
  buildAudioFactRows,
} from "../src/analysis/audioAnalysis.js";

const metadata = {
  duration: 237,
  size: 5567938,
};

const analysis = {
  status: "Ready",
  peakDb: "-1.6 dB",
  clippingRisk: "Low",
  dynamics: "Moderate",
  sampleRate: 48000,
  channels: 2,
  brightness: "Dark / Warm",
  textureStability: "Unstable / Busy",
};

const classifiedOptions = {
  includeEvidenceClassification: true,
};

function find(rows, label) {
  const row = rows.find((item) => item.label === label);
  assert.ok(row, label);
  return row;
}

test("direct audio measurements receive explicit measurement classification", () => {
  const rows = buildAudioFactRows(
    metadata,
    analysis,
    "Draft",
    classifiedOptions
  );

  for (const label of [
    "Duration",
    "Size",
    "Peak",
    "Sample Rate",
    "Channels",
  ]) {
    assert.equal(
      find(rows, `Draft ${label}`).evidenceType,
      "measurement"
    );
  }
});

test("interpretative signal indicators are classified as heuristics", () => {
  const rows = buildAudioFactRows(
    metadata,
    analysis,
    "Edit",
    classifiedOptions
  );

  for (const label of [
    "Clipping Risk",
    "Dynamics",
    "Technical Readiness",
    "Brightness",
    "Texture Stability",
  ]) {
    assert.equal(
      find(rows, `Edit ${label}`).evidenceType,
      "heuristic"
    );
  }
});

test("classification preserves existing labels, values and ordering", () => {
  const legacy = buildAudioFactRows(
    metadata,
    analysis,
    "Draft"
  );

  const classified = buildAudioFactRows(
    metadata,
    analysis,
    "Draft",
    classifiedOptions
  );

  const stripped = classified.map(
    ({ evidenceType, ...row }) => {
      assert.ok(evidenceType);
      return row;
    }
  );

  assert.deepEqual(stripped, legacy);

  assert.ok(legacy.every(
    (row) => !Object.hasOwn(row, "evidenceType")
  ));
});

test("metadata-only reports do not invent heuristic indicators", () => {
  const rows = buildAudioFactRows(
    metadata,
    null,
    "Draft",
    classifiedOptions
  );

  assert.equal(rows.length, 2);

  assert.ok(rows.every(
    (row) => row.evidenceType === "measurement"
  ));
});

test("pending and failed analysis remain status information", () => {
  for (const status of ["Waiting", "Queued", "Error"]) {
    const rows = buildAudioFactRows(
      metadata,
      { status },
      "Draft",
      classifiedOptions
    );

    const state = find(rows, "Draft Analysis");

    assert.equal(state.evidenceType, "status");
    assert.equal(state.value, status);

    assert.ok(rows.every(
      (row) => row.evidenceType !== "heuristic"
    ));
  }
});

test("source WAV properties and decoded properties remain distinct measurements", () => {
  const rows = buildAudioFactRows(
    metadata,
    {
      ...analysis,
      sourceWav: {
        sampleRate: 44100,
        bitDepth: 16,
        channels: 2,
        encoding: "PCM",
      },
      sourcePcm16Peak: {
        peakDb: -1.25,
      },
    },
    "Draft",
    {
      includeSourceWav: true,
      includeEvidenceClassification: true,
    }
  );

  for (const label of [
    "Decoded Peak",
    "Decoded Analysis Sample Rate",
    "Decoded Channels",
    "Source WAV Sample Rate",
    "Source WAV Bit Depth",
    "Source WAV Channels",
    "Source WAV Encoding",
    "Source PCM16 Sample Peak",
  ]) {
    assert.equal(
      find(rows, `Draft ${label}`).evidenceType,
      "measurement"
    );
  }

  assert.equal(
    find(rows, "Draft Decoded Analysis Sample Rate").value,
    "48000 Hz"
  );

  assert.equal(
    find(rows, "Draft Source WAV Sample Rate").value,
    "44100 Hz"
  );

  assert.equal(
    find(rows, "Draft Source PCM16 Sample Peak").value,
    "-1.25 dBFS"
  );
});

test("empty evidence does not generate assessment rows", () => {
  assert.deepEqual(
    buildAudioFactRows(
      null,
      null,
      "Draft",
      classifiedOptions
    ),
    []
  );
});

test("classification does not expose private input fields", () => {
  const rows = buildAudioFactRows(
    {
      ...metadata,
      name: "PRIVATE_FILENAME.wav",
      sha256: "a".repeat(64),
    },
    {
      ...analysis,
      producerNotes: "PRIVATE_PRODUCER_NOTE",
    },
    "Draft",
    classifiedOptions
  );

  assert.doesNotMatch(
    JSON.stringify(rows),
    /PRIVATE_|sha256|a{64}/
  );
});
