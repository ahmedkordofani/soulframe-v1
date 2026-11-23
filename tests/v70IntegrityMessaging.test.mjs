import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const panel = readFileSync(
  new URL(
    "../src/listening/ProducerBeforeAfterVerificationPanel.jsx",
    import.meta.url
  ),
  "utf8"
);

test("confirmed fingerprint matches receive integrity messaging", () => {
  assert.match(panel, /originalConnection === "fingerprint-match"/);
  assert.match(panel, /revisedConnection === "fingerprint-match"/);
  assert.match(
    panel,
    /Both recordings match their saved SHA-256 fingerprints/
  );
});

test("unverified recordings retain a cautionary message", () => {
  assert.match(
    panel,
    /Audio identity is not fully fingerprint-verified/
  );

  assert.match(
    panel,
    /Existing producer evidence is preserved/
  );

  assert.doesNotMatch(
    panel,
    /Matching filenames and sizes do not prove identical audio/
  );
});