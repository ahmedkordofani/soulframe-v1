import test from "node:test";
import assert from "node:assert/strict";

import {
  buildSavedProjectRecord,
  saveSavedProjects,
  loadSavedProjects,
  buildSavedProjectsBackup,
  parseSavedProjectsBackup,
} from "../src/session/sessionStorage.js";

import {
  sanitizeStoredProducerObservations,
} from "../src/listening/producerObservations.js";

import {
  defaultProjectSession,
} from "../src/core/projectDefaults.js";

const confirmed = {
  id: "observation-project-a",
  timestampSeconds: 84,
  category: "Vocals",
  severity: "Moderate",
  observation: "Vocals drop.",
  suggestedAction: "Bring vocals up again.",
  evidenceStatus: "producer-confirmed",
  createdAt: "2026-11-18T16:00:00.000Z",
};

function makeProjects() {
  const first = buildSavedProjectRecord(
    { ...defaultProjectSession, projectName: "Listening Test A" },
    "draft",
    "marcel",
    [confirmed]
  );

  const second = buildSavedProjectRecord(
    { ...defaultProjectSession, projectName: "Isolation Test B" },
    "draft",
    "marcel",
    []
  );

  return [
    { ...first, id: "snapshot-a" },
    { ...second, id: "snapshot-b" },
  ];
}

function withStorage(run) {
  const previous = globalThis.window;
  const values = new Map();

  globalThis.window = {
    localStorage: {
      getItem(key) {
        return values.get(key) ?? null;
      },
      setItem(key, value) {
        values.set(key, String(value));
      },
    },
  };

  try {
    return run();
  } finally {
    if (previous === undefined) {
      delete globalThis.window;
    } else {
      globalThis.window = previous;
    }
  }
}

function observationsFor(records, id) {
  const record = records.find((item) => item.id === id);

  if (!record) return [];

  return sanitizeStoredProducerObservations(
    record.producerObservations
  );
}

test("separate projects round-trip through browser storage", () => {
  withStorage(() => {
    saveSavedProjects(makeProjects());

    const restored = loadSavedProjects();

    assert.equal(restored.length, 2);
    assert.equal(restored[0].projectSession.projectName, "Listening Test A");
    assert.equal(restored[1].projectSession.projectName, "Isolation Test B");
  });
});

test("restoring project A returns only its confirmed observation", () => {
  withStorage(() => {
    saveSavedProjects(makeProjects());

    const restored = observationsFor(
      loadSavedProjects(),
      "snapshot-a"
    );

    assert.deepEqual(restored, [confirmed]);
  });
});

test("loading project B does not inherit project A observations", () => {
  withStorage(() => {
    saveSavedProjects(makeProjects());

    const restored = observationsFor(
      loadSavedProjects(),
      "snapshot-b"
    );

    assert.deepEqual(restored, []);
  });
});

test("switching A to B to A preserves snapshot isolation", () => {
  withStorage(() => {
    saveSavedProjects(makeProjects());

    const saved = loadSavedProjects();

    assert.equal(observationsFor(saved, "snapshot-a").length, 1);
    assert.equal(observationsFor(saved, "snapshot-b").length, 0);
    assert.deepEqual(observationsFor(saved, "snapshot-a"), [confirmed]);
  });
});

test("legacy snapshots without observations restore as empty", () => {
  const legacy = buildSavedProjectRecord(
    defaultProjectSession,
    "draft",
    "marcel"
  );

  assert.equal(
    Object.hasOwn(legacy, "producerObservations"),
    false
  );

  assert.deepEqual(
    sanitizeStoredProducerObservations(legacy.producerObservations),
    []
  );
});

test("backup export keeps each project's observations separate", () => {
  const backup = buildSavedProjectsBackup(makeProjects());
  const restored = parseSavedProjectsBackup(backup);

  assert.deepEqual(
    observationsFor(restored, "snapshot-a"),
    [confirmed]
  );

  assert.deepEqual(
    observationsFor(restored, "snapshot-b"),
    []
  );
});

test("unverified records are not restored as producer evidence", () => {
  const projects = makeProjects();

  projects[1].producerObservations = [
    {
      ...confirmed,
      id: "unverified-observation",
      evidenceStatus: "automated-suggestion",
    },
  ];

  assert.deepEqual(
    observationsFor(projects, "snapshot-b"),
    []
  );
});

test("producer observations remain outside projectSession", () => {
  const projects = makeProjects();

  for (const project of projects) {
    assert.equal(
      Object.hasOwn(project.projectSession, "producerObservations"),
      false
    );
  }
});