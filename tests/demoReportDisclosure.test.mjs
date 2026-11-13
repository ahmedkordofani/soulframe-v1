import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");

test("demo assessment disclosure is explicitly defined", () => {
  assert.ok(source.includes('const DEMO_REPORT_DISCLOSURE ='));
  assert.ok(source.includes("not findings calculated from the uploaded audio"));
});

test("on-screen humanization score identifies demo data", () => {
  assert.ok(source.includes("Sample Humanization Assessment - Demo Data"));
  assert.ok(source.includes("{DEMO_REPORT_DISCLOSURE}</p>"));
});

test("downloadable reports contain the demo-data disclosure", () => {
  assert.ok(source.includes(
    'lines.push("ASSESSMENT SOURCE: DEMO PRESET - NOT AN AUDIO ASSESSMENT");'
  ));
  assert.ok(source.includes("lines.push(DEMO_REPORT_DISCLOSURE);"));
});