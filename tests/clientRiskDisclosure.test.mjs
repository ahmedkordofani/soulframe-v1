import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(
  new URL("../src/App.jsx", import.meta.url),
  "utf8"
);

test("client-risk heading identifies demo data", () => {
  assert.match(
    source,
    /Sample Client-Risk Scenario - Demo Preset/
  );

  assert.doesNotMatch(
    source,
    />Client-Risk Summary<\/h2>/
  );
});

test("client-risk scenario requires listening verification", () => {
  assert.match(
    source,
    /not an audio-derived risk assessment/
  );

  assert.match(
    source,
    /Verify through producer listening before making client-facing claims/
  );
});

test("existing client-risk data and display remain available", () => {
  assert.match(source, /\{report\.clientRisk\}<\/p>/);

  const presets = source.match(/clientRisk:\s*"/g) || [];
  assert.equal(presets.length, 4);
});