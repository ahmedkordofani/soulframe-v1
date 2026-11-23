import test from "node:test";
import assert from "node:assert/strict";

import {
  getRecordingReconnectionStatus,
} from "../src/listening/recordingReconnection.js";

const saved = {
  name: "Original Draft.wav",
  size: 103600,
};

const loaded = {
  name: "Original Draft.wav",
  size: 103600,
};

test("detects matching recording metadata", () => {
  assert.equal(
    getRecordingReconnectionStatus(saved, loaded, "blob:audio"),
    "metadata-match"
  );
});

test("detects a different recording name", () => {
  assert.equal(
    getRecordingReconnectionStatus(
      saved,
      { ...loaded, name: "Different.wav" },
      "blob:audio"
    ),
    "metadata-mismatch"
  );
});

test("detects a different recording size", () => {
  assert.equal(
    getRecordingReconnectionStatus(
      saved,
      { ...loaded, size: 99999 },
      "blob:audio"
    ),
    "metadata-mismatch"
  );
});

test("recognizes missing audio after restoration", () => {
  assert.equal(
    getRecordingReconnectionStatus(saved, null, ""),
    "not-loaded"
  );
});

test("requires an active audio URL", () => {
  assert.equal(
    getRecordingReconnectionStatus(saved, loaded, ""),
    "not-loaded"
  );
});

test("handles projects without saved comparisons", () => {
  assert.equal(
    getRecordingReconnectionStatus(null, loaded, "blob:audio"),
    "no-saved-reference"
  );
});

test("rejects malformed loaded metadata", () => {
  assert.equal(
    getRecordingReconnectionStatus(
      saved,
      { name: "Original Draft.wav", size: -1 },
      "blob:audio"
    ),
    "metadata-mismatch"
  );
});