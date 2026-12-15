import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildProducerRevisionTasks } from "../src/listening/producerRevisionTasks.js";
import {
  buildPrioritizedProducerRevisionTasks,
  updateProducerRevisionProgress,
} from "../src/listening/producerRevisionProgress.js";

const date = "2026-12-14T12:00:00.000Z";
const observation = (id, timestampSeconds, severity) => ({
  id, timestampSeconds, severity, category: "Texture",
  observation: `Synthetic observation ${id}`,
  suggestedAction: `Synthetic action ${id}`,
  evidenceStatus: "producer-confirmed", createdAt: date,
});
const recorded = (observationId, status) => ({
  observationId, status, updatedAt: date,
  verifiedAt: status === "verified" ? date : null,
});
const ids = (tasks) => tasks.map((task) => task.id);
const fixtures = () => [
  observation("low", 1, "Low"),
  observation("high-later", 4, "High"),
  observation("moderate", 2, "Moderate"),
  observation("high-earlier", 3, "High"),
];

test("private display prioritises open severity then timestamp", () => {
  assert.deepEqual(ids(buildPrioritizedProducerRevisionTasks(fixtures())),
    ["high-earlier", "high-later", "moderate", "low"]);
});

test("all open progress states retain severity priority", () => {
  const progress = [recorded("high-later", "needs-review"), recorded("low", "in-progress")];
  assert.deepEqual(ids(buildPrioritizedProducerRevisionTasks(fixtures(), progress)),
    ["high-earlier", "high-later", "moderate", "low"]);
});

test("recorded verified tasks appear last in chronological order", () => {
  const progress = [recorded("high-earlier", "verified"), recorded("low", "verified")];
  assert.deepEqual(ids(buildPrioritizedProducerRevisionTasks(fixtures(), progress)),
    ["high-later", "moderate", "low", "high-earlier"]);
});

test("reopened tasks return to the open severity queue", () => {
  const observations = fixtures();
  const progress = updateProducerRevisionProgress(
    [recorded("high-earlier", "verified")], observations,
    "high-earlier", "needs-review", { updatedAt: date }
  );
  assert.deepEqual(ids(buildPrioritizedProducerRevisionTasks(observations, progress)),
    ["high-earlier", "high-later", "moderate", "low"]);
});

test("invalid observations and invalid or orphan progress cannot influence priority", () => {
  const observations = [...fixtures(), { ...observation("invalid", 0, "High"), evidenceStatus: "automated" }];
  const progress = [recorded("invalid", "verified"), { ...recorded("high-earlier", "verified"), verifiedAt: null }];
  assert.deepEqual(ids(buildPrioritizedProducerRevisionTasks(observations, progress)),
    ["high-earlier", "high-later", "moderate", "low"]);
  assert.deepEqual(buildPrioritizedProducerRevisionTasks(null, null), []);
});

test("display order leaves canonical task order and inputs unchanged", () => {
  const observations = fixtures();
  const progress = [recorded("high-earlier", "verified")];
  const before = JSON.stringify({ observations, progress });
  const canonical = buildProducerRevisionTasks(observations);
  const prioritized = buildPrioritizedProducerRevisionTasks(observations, progress);
  assert.deepEqual(ids(canonical), ["low", "moderate", "high-earlier", "high-later"]);
  assert.deepEqual([...prioritized].sort((a, b) => a.timestampSeconds - b.timestampSeconds), canonical);
  assert.equal(JSON.stringify({ observations, progress }), before);
});

test("equal severity and timestamp preserve existing task order", () => {
  const observations = [observation("b", 1, "High"), observation("a", 1, "High")];
  assert.deepEqual(ids(buildPrioritizedProducerRevisionTasks(observations)), ["b", "a"]);
});

test("both private revision views use the same display order without changing verification controls", () => {
  const section = readFileSync(new URL("../src/listening/ProducerRevisionTasksSection.jsx", import.meta.url), "utf8");
  assert.match(section, /const tasks = buildPrioritizedProducerRevisionTasks\(observations, progress\);/);
  assert.match(section, /tasks\.map\(/);
  assert.match(section, /getProducerRevisionStatus\(/);
  assert.match(section, /window\.confirm\(/);
  assert.match(section, /Private producer workspace guidance/);
});
