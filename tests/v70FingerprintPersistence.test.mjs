import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  getRecordingReconnectionStatus,
  isAudioFingerprintReady,
} from "../src/listening/recordingReconnection.js";

const hashA = "a".repeat(64);
const hashB = "b".repeat(64);

const saved = {
  name: "Wartime Relics.mp3",
  size: 1000,
  sha256: hashA,
};

const loaded = {
  ...saved,
  sha256Status: "ready",
};

test("recognizes valid completed fingerprints", () => {
  assert.equal(isAudioFingerprintReady(loaded), true);
  assert.equal(isAudioFingerprintReady({
    ...loaded,
    sha256Status: "pending",
  }), false);
});

test("confirms matching SHA-256 fingerprints", () => {
  assert.equal(
    getRecordingReconnectionStatus(saved, loaded, "blob:audio"),
    "fingerprint-match"
  );
});

test("detects changed bytes with identical metadata", () => {
  assert.equal(
    getRecordingReconnectionStatus(
      saved,
      { ...loaded, sha256: hashB },
      "blob:audio"
    ),
    "fingerprint-mismatch"
  );
});

test("does not treat pending fingerprints as verified", () => {
  assert.equal(
    getRecordingReconnectionStatus(
      saved,
      { ...loaded, sha256Status: "pending" },
      "blob:audio"
    ),
    "fingerprint-pending"
  );
});

test("does not accept unavailable fingerprints", () => {
  assert.equal(
    getRecordingReconnectionStatus(
      saved,
      { ...loaded, sha256Status: "unavailable" },
      "blob:audio"
    ),
    "fingerprint-unavailable"
  );
});

test("rejects invalid saved fingerprint references", () => {
  assert.equal(
    getRecordingReconnectionStatus(
      { ...saved, sha256: "invalid" },
      loaded,
      "blob:audio"
    ),
    "fingerprint-invalid-reference"
  );
});

test("preserves legacy metadata-only status", () => {
  const legacy = {
    name: saved.name,
    size: saved.size,
  };

  assert.equal(
    getRecordingReconnectionStatus(legacy, loaded, "blob:audio"),
    "metadata-match"
  );
});

test("comparison editor records both fingerprints", () => {
  const panel = readFileSync(
    new URL(
      "../src/listening/ProducerBeforeAfterVerificationPanel.jsx",
      import.meta.url
    ),
    "utf8"
  );

  assert.match(panel, /sha256: originalMetadata\.sha256/);
  assert.match(panel, /sha256: revisedMetadata\.sha256/);
  assert.match(panel, /fingerprintsReady\s*&&/);
  assert.match(panel, /fingerprint-mismatch/);
});