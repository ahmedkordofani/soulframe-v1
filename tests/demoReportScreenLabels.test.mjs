import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(
  new URL("../src/App.jsx", import.meta.url),
  "utf8"
);

test("draft and comparison headings identify demo presets", () => {
  assert.ok(source.includes('"Draft Review Report - Demo Preset"'));
  assert.ok(source.includes('"Before / After Report - Demo Preset"'));
});

test("on-screen summary is labelled illustrative", () => {
  assert.match(
    source,
    /Sample Summary - Demo Preset \(not verified by listening\)/
  );

  assert.ok(source.includes("{report.summary}</p>"));
});

test("on-screen verdict identifies its demo source", () => {
  assert.match(
    source,
    /Sample Verdict - Demo Preset \(not verified\)/
  );

  assert.ok(source.includes("{report.verdict}</p>"));
});

test("existing score disclosure remains visible", () => {
  assert.ok(source.includes(
    "Sample Humanization Assessment - Demo Data"
  ));

  assert.ok(source.includes("{DEMO_REPORT_DISCLOSURE}</p>"));
});