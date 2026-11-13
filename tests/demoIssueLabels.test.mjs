import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(
  new URL("../src/App.jsx", import.meta.url),
  "utf8"
);

test("draft review labels identify sample preset content", () => {
  assert.ok(source.includes(
    '"Sample Fix Priorities - Demo Preset"'
  ));

  assert.ok(source.includes(
    '"Sample Issues - Demo Preset"'
  ));
});

test("comparison labels identify sample preset content", () => {
  assert.ok(source.includes(
    '"Sample Next-Pass Priorities - Demo Preset"'
  ));

  assert.ok(source.includes(
    '"Sample Comparison Notes - Demo Preset"'
  ));
});

test("both sections include evidence disclaimers", () => {
  assert.ok(source.includes(
    "Illustrative revision ideas from the selected demo preset."
  ));

  assert.ok(source.includes(
    "Illustrative timecoded examples, not findings calculated from the uploaded audio."
  ));

  assert.ok(source.includes(
    "Verify each example by listening."
  ));
});

test("existing priority and issue rendering remains intact", () => {
  assert.ok(source.includes("report.priorities.map("));
  assert.ok(source.includes("report.issues.map("));
  assert.ok(source.includes("{issue.time} - {issue.category}"));
  assert.ok(source.includes("{issue.fix}"));
});