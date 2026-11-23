import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const app = readFileSync(
  new URL("../src/App.jsx", import.meta.url),
  "utf8"
);

function getCleanupEffects() {
  return [...app.matchAll(
    /useEffect\(\(\) => \(\) => \{([\s\S]*?)\}, \[([^\]]*)\]\);/g
  )].map((match) => ({
    body: match[1],
    dependencies: match[2].trim(),
  }));
}

test("original audio has independent URL cleanup", () => {
  const effect = getCleanupEffects().find(
    (entry) => entry.dependencies === "draftAudioUrl"
  );

  assert.ok(effect, "Missing original audio cleanup");
  assert.match(
    effect.body,
    /URL\.revokeObjectURL\(draftAudioUrl\)/
  );
  assert.doesNotMatch(effect.body, /humanizedAudioUrl/);
});

test("revised audio has independent URL cleanup", () => {
  const effect = getCleanupEffects().find(
    (entry) => entry.dependencies === "humanizedAudioUrl"
  );

  assert.ok(effect, "Missing revised audio cleanup");
  assert.match(
    effect.body,
    /URL\.revokeObjectURL\(humanizedAudioUrl\)/
  );
  assert.doesNotMatch(effect.body, /draftAudioUrl/);
});

test("audio cleanup does not share both dependencies", () => {
  const effects = getCleanupEffects();

  assert.equal(
    effects.some((entry) =>
      entry.dependencies.includes("draftAudioUrl") &&
      entry.dependencies.includes("humanizedAudioUrl")
    ),
    false
  );
});