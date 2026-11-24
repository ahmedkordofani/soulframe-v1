import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

import {
  sanitizeStoredProducerObservations,
} from "../src/listening/producerObservations.js";

import {
  sanitizeProducerRevisionProgress,
} from "../src/listening/producerRevisionProgress.js";

import {
  sanitizeProducerBeforeAfterVerifications,
} from "../src/listening/producerBeforeAfterVerification.js";

const app = readFileSync(
  new URL("../src/App.jsx", import.meta.url),
  "utf8"
);

const start = app.indexOf(
  "function handleProducerObservationsChange(update) {"
);

const end = app.indexOf(
  "function handleProducerBeforeAfterVerificationChange(record) {",
  start
);

assert.ok(start >= 0 && end > start);

const handlerSource = app.slice(start, end);

const timestamp = "2026-11-24T00:00:00.000Z";

function makeObservation(id, seconds) {
  return {
    id,
    timestampSeconds: seconds,
    category: "Vocals",
    severity: "Moderate",
    observation: "Vocals drop",
    suggestedAction: "Restore vocal presence",
    evidenceStatus: "producer-confirmed",
    createdAt: timestamp,
  };
}

function makeProgress(observationId) {
  return {
    observationId,
    status: "verified",
    updatedAt: timestamp,
    verifiedAt: timestamp,
  };
}

function makeComparison(observationId) {
  return {
    observationId,
    originalAudio: {
      name: "Original.mp3",
      size: 100000,
      sha256: "a".repeat(64),
    },
    revisedAudio: {
      name: "Revision.wav",
      size: 200000,
      sha256: "b".repeat(64),
    },
    beforeNote: "Vocals drop",
    afterNote: "Vocals restored",
    outcome: "partially-improved",
    confirmedAt: timestamp,
    evidenceStatus: "producer-confirmed",
    audience: "producer",
  };
}

function createScenario() {
  const first = makeObservation("one", 84);
  const second = makeObservation("two", 120);

  let observations = [first, second];

  let progress = [
    makeProgress("one"),
    makeProgress("two"),
  ];

  let comparisons = [
    makeComparison("one"),
    makeComparison("two"),
  ];

  const handler = runInNewContext(
    `${handlerSource}\nhandleProducerObservationsChange`,
    {
      producerObservations: observations,
      sanitizeStoredProducerObservations,
      sanitizeProducerRevisionProgress,
      sanitizeProducerBeforeAfterVerifications,

      setProducerObservations(value) {
        observations = value;
      },

      setProducerRevisionProgress(update) {
        progress = update(progress);
      },

      setProducerBeforeAfterVerifications(update) {
        comparisons = update(comparisons);
      },
    }
  );

  return {
    first,
    second,
    change: handler,

    get observations() {
      return observations;
    },

    get progress() {
      return progress;
    },

    get comparisons() {
      return comparisons;
    },
  };
}

test("removing one observation clears only its dependent evidence", () => {
  const scenario = createScenario();

  scenario.change([scenario.second]);

  assert.deepEqual(
    scenario.observations.map((entry) => entry.id),
    ["two"]
  );

  assert.deepEqual(
    scenario.progress,
    [makeProgress("two")]
  );

  assert.deepEqual(
    scenario.comparisons,
    [makeComparison("two")]
  );
});

test("removing every observation clears all dependent evidence", () => {
  const scenario = createScenario();

  scenario.change([]);

  assert.deepEqual(scenario.observations, []);
  assert.deepEqual(scenario.progress, []);
  assert.deepEqual(scenario.comparisons, []);
});

test("adding an observation preserves existing evidence and fingerprints", () => {
  const scenario = createScenario();

  scenario.change([
    scenario.first,
    scenario.second,
    makeObservation("three", 180),
  ]);

  assert.equal(scenario.observations.length, 3);

  assert.deepEqual(
    scenario.progress,
    [makeProgress("one"), makeProgress("two")]
  );

  assert.deepEqual(
    scenario.comparisons,
    [makeComparison("one"), makeComparison("two")]
  );
});

test("changing an observation invalidates its previous verification", () => {
  const scenario = createScenario();

  scenario.change([
    {
      ...scenario.first,
      suggestedAction: "Re-record the vocal",
    },
    scenario.second,
  ]);

  assert.equal(scenario.observations.length, 2);

  assert.deepEqual(
    scenario.progress,
    [makeProgress("two")]
  );

  assert.deepEqual(
    scenario.comparisons,
    [makeComparison("two")]
  );
});

test("reordering unchanged observations preserves evidence", () => {
  const scenario = createScenario();

  scenario.change([
    scenario.second,
    scenario.first,
  ]);

  assert.equal(scenario.progress.length, 2);
  assert.equal(scenario.comparisons.length, 2);
});

test("invalid observations cannot retain dependent evidence", () => {
  const scenario = createScenario();

  scenario.change([
    {
      ...scenario.first,
      evidenceStatus: "automated",
    },
    scenario.second,
  ]);

  assert.equal(scenario.observations.length, 1);

  assert.deepEqual(
    scenario.progress,
    [makeProgress("two")]
  );

  assert.deepEqual(
    scenario.comparisons,
    [makeComparison("two")]
  );
});

test("report observation changes use the dependency handler", () => {
  assert.match(
    app,
    /onProducerObservationsChange=\{handleProducerObservationsChange\}/
  );

  assert.doesNotMatch(
    app,
    /onProducerObservationsChange=\{setProducerObservations\}/
  );
});