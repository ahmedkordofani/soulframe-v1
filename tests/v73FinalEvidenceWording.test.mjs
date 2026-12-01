import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

import {
  buildHumanizationActionPlan,
} from "../src/analysis/audioAnalysis.js";

const app = readFileSync(
  new URL("../src/App.jsx", import.meta.url),
  "utf8"
);

const audio = readFileSync(
  new URL("../src/analysis/audioAnalysis.js", import.meta.url),
  "utf8"
);

const mapperSource = app.match(
  /^function makeClientSafeAction\([^\r\n]*\{[\s\S]*?^\}[ \t]*\r?$/m
);

assert.ok(mapperSource, "Client action mapper missing");

const makeClientSafeAction = runInNewContext(
  mapperSource[0] + "\nmakeClientSafeAction;"
);

const knownActions = [
  "Smooth harsh top-end",
  "Stabilize generated texture",
  "Restore emotional movement",
  "Create safer headroom",
  "Focus on musical realism",
];

test("client recommendations remain conditional on evidence", () => {
  for (const action of knownActions) {
    const result = makeClientSafeAction({
      priority: "High",
      action,
      detail: "PRIVATE_PRODUCER_EVIDENCE",
    });

    assert.equal(result.priority, "High");

    assert.match(result.detail, /if /);

    assert.match(
      result.detail,
      /review|check|verify/i
    );

    assert.doesNotMatch(
      JSON.stringify(result),
      /PRIVATE_PRODUCER_EVIDENCE/
    );

    assert.deepEqual(
      Object.keys(result).sort(),
      ["action", "detail", "priority"]
    );
  }
});

test("unknown actions retain the client privacy fallback", () => {
  const result = makeClientSafeAction({
    priority: "PRIVATE_PRIORITY",
    action: "PRIVATE_ACTION",
    detail: "PRIVATE_DETAIL",
    sha256: "PRIVATE_FINGERPRINT",
  });

  assert.equal(result.priority, "Review");

  assert.equal(
    result.action,
    "Confirm the next revision step"
  );

  assert.doesNotMatch(
    JSON.stringify(result),
    /PRIVATE_/
  );
});

test("producer action details distinguish suggestions from confirmed findings", () => {
  const actions = buildHumanizationActionPlan({
    status: "Ready",
    brightness: "Bright / Potentially Harsh",
    textureStability: "Unstable / Busy",
    dynamics: "Compressed",
    clippingRisk: "High",
  });

  assert.equal(actions.length, 4);

  assert.deepEqual(
    actions.map((item) => item.action),
    knownActions.slice(0, 4)
  );

  for (const item of actions) {
    assert.match(item.detail, /\bif\b/i);
  }

  const texture = actions.find(
    (item) => item.action === "Stabilize generated texture"
  );

  assert.match(
    texture.detail,
    /does not establish AI origin/
  );

  const stable = buildHumanizationActionPlan({
    status: "Ready",
    brightness: "Balanced",
    textureStability: "Stable",
    dynamics: "Moderate",
    clippingRisk: "Low",
  });

  assert.equal(stable.length, 1);

  assert.match(
    stable[0].detail,
    /before deciding whether any creative changes are needed/
  );

  assert.equal(
    buildHumanizationActionPlan(null)[0].priority,
    "Waiting"
  );
});

test("report heading and comparison description remain evidence-neutral", () => {
  assert.ok(app.includes(
    'lines.push("BEFORE / AFTER TECHNICAL INDICATOR CHANGES");'
  ));

  assert.ok(!app.includes(
    'lines.push("BEFORE / AFTER HUMANIZATION DELTA");'
  ));

  assert.ok(!app.includes(
    "summarize what improved"
  ));

  assert.ok(app.includes(
    "Musical changes require producer listening and assessment."
  ));

  assert.ok(audio.includes(
    "Confirm whether any tonal, textural or dynamic concerns are audible before deciding on revisions."
  ));
});

test("review disclosure distinguishes real measurements from demo assessments", () => {
  assert.ok(app.includes(
    "Uploaded audio provides browser-decoded measurements and signal-based heuristics."
  ));

  assert.ok(app.includes(
    "Demo presets contain illustrative musical assessments."
  ));

  assert.ok(app.includes(
    "Producer listening is required to establish musical findings."
  ));

  assert.ok(!app.includes(
    "Prototype mode: simulated analysis."
  ));

  assert.ok(app.includes(
    '{testsPassed ? "passed" : "failed"}'
  ));
});
