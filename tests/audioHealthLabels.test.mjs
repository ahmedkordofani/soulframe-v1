import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(
  new URL("../src/App.jsx", import.meta.url),
  "utf8"
);

const start = source.indexOf(
  "function AudioHealthCheck({ analysis, label }) {"
);

const end = source.indexOf("\n}", start);

test("audio health check identifies browser-decoded measurements", () => {
  assert.ok(start >= 0);
  assert.ok(end > start);

  const component = source.slice(start, end);

  assert.match(
    component,
    /label: "Decoded Peak Level", value: analysis\.peakDb/
  );

  assert.match(
    component,
    /label: "Decoded Clipping Risk", value: analysis\.clippingRisk/
  );

  assert.match(
    component,
    /label: "Decoded Sample Rate", value: analysis\.sampleRate/
  );

  assert.doesNotMatch(component, /label: "Peak Level"/);
  assert.doesNotMatch(component, /label: "Clipping Risk"/);
  assert.doesNotMatch(component, /label: "Sample Rate"/);
});