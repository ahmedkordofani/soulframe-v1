import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(
  new URL("../src/App.jsx", import.meta.url),
  "utf8"
);

const component = source.match(
  /^function AudioHealthCheck\([^\r\n]*\{[\s\S]*?^\}[ \t]*\r?$/m
)?.[0];

test("audio health check identifies browser-decoded measurements", () => {
  assert.ok(component, "AudioHealthCheck not found");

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