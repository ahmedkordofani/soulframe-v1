import test from "node:test";
import assert from "node:assert/strict";

import {
  toHostedProjectInsert,
  fromHostedProjectRow,
} from "../src/hosted/projectMapper.js";

import {
  buildCloudUpdateArguments,
} from "../src/hosted/cloudMutationContract.js";

const ID = "12345678-1234-4234-8234-123456789abc";

function makePayload() {
  return {
    projectSession: {
      projectName: "SoulFrame Privacy Test",
      clientName: "Synthetic Client",
      producerNotes: "General project notes",
    },
    reviewMode: "compare",
    selectedPreset: "marcel",
  };
}

const privateEvidence = {
  producerObservations: [
    { observation: "PRIVATE_OBSERVATION" },
  ],
  producerRevisionProgress: [
    { status: "verified" },
  ],
  producerBeforeAfterVerifications: [
    {
      beforeNote: "PRIVATE_COMPARISON",
      originalAudio: {
        sha256: "a".repeat(64),
      },
    },
  ],
  sha256: "b".repeat(64),
  audioMetadata: {
    name: "Private Recording.wav",
  },
  audioBytes: [1, 2, 3],
  audioBase64: "AAAA",
  audioUrl: "blob:private-recording",
};

test("cloud insert rejects private evidence at the payload root", () => {
  for (const [key, value] of Object.entries(privateEvidence)) {
    assert.throws(
      () => toHostedProjectInsert({
        ...makePayload(),
        [key]: value,
      }),
      /Expected project metadata only/,
      `Unexpectedly accepted root field: ${key}`
    );
  }
});

test("cloud insert rejects private evidence inside projectSession", () => {
  for (const [key, value] of Object.entries(privateEvidence)) {
    const payload = makePayload();

    payload.projectSession[key] = value;

    assert.throws(
      () => toHostedProjectInsert(payload),
      /Unsupported projectSession field/,
      `Unexpectedly accepted session field: ${key}`
    );
  }
});

test("cloud metadata cannot contain nested producer evidence objects", () => {
  for (const field of [
    "projectName",
    "clientName",
    "producerNotes",
    "mainConcern",
  ]) {
    const payload = makePayload();

    payload.projectSession[field] = {
      text: "Project metadata",
      ...privateEvidence,
    };

    assert.throws(
      () => toHostedProjectInsert(payload),
      TypeError,
      `Unexpectedly accepted nested evidence in ${field}`
    );
  }
});

test("cloud mapper rejects inherited object property names", () => {
  for (const key of [
    "constructor",
    "toString",
    "valueOf",
    "hasOwnProperty",
    "__proto__",
  ]) {
    const payload = makePayload();

    Object.defineProperty(payload.projectSession, key, {
      value: "Unsupported metadata",
      enumerable: true,
      configurable: true,
    });

    assert.throws(
      () => toHostedProjectInsert(payload),
      /Unsupported projectSession field/,
      `Unexpectedly accepted property: ${key}`
    );
  }
});

test("legitimate cloud metadata and general producer notes remain supported", () => {
  const payload = makePayload();
  const before = JSON.stringify(payload);

  assert.deepEqual(
    toHostedProjectInsert(payload),
    {
      project_name: "SoulFrame Privacy Test",
      client_name: "Synthetic Client",
      producer_notes: "General project notes",
      review_mode: "compare",
      selected_preset: "marcel",
    }
  );

  assert.equal(JSON.stringify(payload), before);
});

test("revision-safe cloud updates reject private producer evidence", () => {
  for (const [key, value] of Object.entries(privateEvidence)) {
    assert.throws(
      () => buildCloudUpdateArguments(
        ID,
        1,
        {
          ...makePayload(),
          [key]: value,
        }
      ),
      TypeError
    );

    const nested = makePayload();
    nested.projectSession[key] = value;

    assert.throws(
      () => buildCloudUpdateArguments(ID, 1, nested),
      TypeError
    );
  }

  const args = buildCloudUpdateArguments(
    ID,
    1,
    makePayload()
  );

  assert.equal(args.p_project_id, ID);
  assert.equal(args.p_expected_revision, 1);

  assert.deepEqual(
    Object.keys(args.p_changes).sort(),
    [
      "project_name",
      "client_name",
      "track_type",
      "ai_tool",
      "current_stage",
      "main_concern",
      "client_goal",
      "producer_notes",
      "review_mode",
      "selected_preset",
    ].sort()
  );

  assert.equal(
    args.p_changes.producer_notes,
    "General project notes"
  );
});

test("hosted row mapping cannot restore unsupported private evidence", () => {
  const restored = fromHostedProjectRow({
    id: ID,
    revision: 1,
    ...toHostedProjectInsert(makePayload()),
    ...privateEvidence,
    producer_observations: privateEvidence.producerObservations,
    producer_revision_progress: privateEvidence.producerRevisionProgress,
    producer_before_after_verifications:
      privateEvidence.producerBeforeAfterVerifications,
    audio_sha256: "c".repeat(64),
  });

  assert.deepEqual(restored, {
    id: ID,
    revision: 1,
    ...makePayload(),
  });
});