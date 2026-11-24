import test from "node:test";
import assert from "node:assert/strict";

import {
  buildSavedProjectsBackup,
  parseSavedProjectsBackup,
  sanitizeSavedProjectEvidence,
} from "../src/session/sessionStorage.js";

import {
  createProducerObservation,
} from "../src/listening/producerObservations.js";

import {
  createProducerBeforeAfterVerification,
} from "../src/listening/producerBeforeAfterVerification.js";

import {
  sanitizeProducerRevisionProgress,
} from "../src/listening/producerRevisionProgress.js";

const confirmedAt = "2026-11-24T00:00:00.000Z";

const observation = createProducerObservation(
  {
    timestamp: "01:24",
    category: "Vocals",
    severity: "Moderate",
    observation: "Vocals drop",
    suggestedAction: "Restore vocal presence",
    confirmedByProducer: true,
  },
  {
    id: "observation-1",
    createdAt: confirmedAt,
  }
);

const comparison = createProducerBeforeAfterVerification(
  {
    observationId: observation.id,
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
    confirmedByProducer: true,
  },
  [observation],
  { confirmedAt }
);

function makeProject() {
  return {
    id: "project-1",
    title: "Test Project",
    projectSession: {
      projectName: "Test Project",
    },
    reviewMode: "comparison",
    producerObservations: [
      {
        ...observation,
        unexpectedField: "remove this",
      },
    ],
    producerBeforeAfterVerifications: [
      {
        ...comparison,
        originalAudio: {
          ...comparison.originalAudio,
          audioBytes: [1, 2, 3],
        },
        unexpectedField: "remove this",
      },
    ],
  };
}

function rawBackup(projects) {
  return JSON.stringify({
    app: "SoulFrame",
    type: "saved-projects-backup",
    version: "3.5",
    projects,
  });
}

test("backup export preserves fingerprints and removes unsupported evidence fields", () => {
  const project = makeProject();

  const backup = JSON.parse(
    buildSavedProjectsBackup([project])
  );

  const restored = backup.projects[0];

  assert.equal(backup.version, "3.5");

  assert.deepEqual(
    restored.producerObservations,
    [observation]
  );

  assert.deepEqual(
    restored.producerBeforeAfterVerifications,
    [comparison]
  );

  assert.deepEqual(
    restored.projectSession,
    project.projectSession
  );
});

test("backup import excludes invalid and unrelated comparisons", () => {
  const project = makeProject();

  project.producerBeforeAfterVerifications.push(
    {
      ...comparison,
      observationId: "unrelated-observation",
    },
    {
      ...comparison,
      originalAudio: {
        ...comparison.originalAudio,
        sha256: "invalid-hash",
      },
    },
    comparison
  );

  const [restored] = parseSavedProjectsBackup(
    rawBackup([project])
  );

  assert.deepEqual(
    restored.producerBeforeAfterVerifications,
    [comparison]
  );
});

test("legacy metadata-only recording references remain supported", () => {
  const project = makeProject();

  delete project.producerBeforeAfterVerifications[0]
    .originalAudio.sha256;

  delete project.producerBeforeAfterVerifications[0]
    .revisedAudio.sha256;

  const [restored] = parseSavedProjectsBackup(
    buildSavedProjectsBackup([project])
  );

  const [saved] = restored.producerBeforeAfterVerifications;

  assert.equal(saved.originalAudio.name, "Original.mp3");
  assert.equal(saved.revisedAudio.name, "Revision.wav");
  assert.equal(saved.originalAudio.sha256, undefined);
  assert.equal(saved.revisedAudio.sha256, undefined);
  assert.equal(saved.outcome, "partially-improved");
});

test("legacy projects without evidence retain their existing shape", () => {
  const legacy = {
    id: "legacy-project",
    title: "Legacy Project",
    reviewMode: "draft",
    projectSession: {
      projectName: "Legacy Project",
    },
  };

  const [restored] = parseSavedProjectsBackup(
    buildSavedProjectsBackup([legacy])
  );

  assert.deepEqual(restored, legacy);
});

test("unconfirmed observations cannot support restored evidence", () => {
  const project = makeProject();

  project.producerObservations = [
    {
      ...observation,
      evidenceStatus: "automated",
    },
  ];

  project.producerRevisionProgress = [
    {
      taskId: "unrelated-task",
      status: "verified",
    },
  ];

  const restored = sanitizeSavedProjectEvidence(project);

  assert.deepEqual(restored.producerObservations, []);
  assert.deepEqual(restored.producerBeforeAfterVerifications, []);

  assert.deepEqual(
    restored.producerRevisionProgress,
    sanitizeProducerRevisionProgress(
      project.producerRevisionProgress,
      []
    )
  );
});

test("backup sanitization does not mutate the original project", () => {
  const project = makeProject();
  const original = JSON.stringify(project);

  sanitizeSavedProjectEvidence(project);
  buildSavedProjectsBackup([project]);

  assert.equal(JSON.stringify(project), original);
  assert.deepEqual(parseSavedProjectsBackup("invalid json"), []);
});