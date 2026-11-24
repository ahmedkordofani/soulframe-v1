import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const source = readFileSync(
  new URL("../src/App.jsx", import.meta.url),
  "utf8"
);

const start = source.indexOf(
  "function makeClientSafeAction("
);

const end = source.indexOf(
  "function buildClientSafeReportSummaryText(",
  start
);

assert.ok(start >= 0 && end > start);

function createScenario(actions = []) {
  return runInNewContext(
    `${source.slice(start, end)}
    ({
      makeClientSafeAction,
      buildActionPlanForTone,
      buildClientActionPlanText
    })`,
    {
      buildHumanizationActionPlan: () => actions,
      getSessionValue: (session, key) =>
        session[key] || "Not specified",
    }
  );
}

const privateAction = {
  priority: "PRIVATE_PRIORITY",
  action: "PRIVATE_PRODUCER_ACTION",
  detail: "PRIVATE_LISTENING_ASSESSMENT",
  sha256: "a".repeat(64),
  producerNotes: "PRIVATE_PRODUCER_NOTE",
};

test("all five known recommendations retain client-friendly mappings", () => {
  const { makeClientSafeAction } = createScenario();

  const mappings = [
    [
      "Smooth harsh top-end",
      "Refine high-frequency detail",
    ],
    [
      "Stabilize generated texture",
      "Tighten the arrangement texture",
    ],
    [
      "Restore emotional movement",
      "Improve section contrast",
    ],
    [
      "Create safer headroom",
      "Prepare a cleaner export balance",
    ],
    [
      "Focus on musical realism",
      "Refine musical realism",
    ],
  ];

  for (const [original, expected] of mappings) {
    const result = makeClientSafeAction({
      priority: "High",
      action: original,
      detail: "Internal technical instructions",
    });

    assert.equal(result.action, expected);
    assert.equal(result.priority, "High");
    assert.ok(result.detail.length > 0);

    assert.notEqual(
      result.detail,
      "Internal technical instructions"
    );
  }
});

test("unknown actions use a neutral producer-review fallback", () => {
  const { makeClientSafeAction } = createScenario();

  const result = makeClientSafeAction(privateAction);

  assert.equal(result.priority, "Review");

  assert.equal(
    result.action,
    "Confirm the next revision step"
  );

  assert.match(result.detail, /producer will review/);

  const serialized = JSON.stringify(result);

  assert.doesNotMatch(serialized, /PRIVATE_/);
  assert.doesNotMatch(serialized, /sha256/);
  assert.doesNotMatch(serialized, /producerNotes/);
  assert.doesNotMatch(serialized, /a{64}/);
});

test("inherited property names cannot bypass the client mapping", () => {
  const { makeClientSafeAction } = createScenario();

  for (const action of [
    "constructor",
    "__proto__",
    "toString",
    "valueOf",
    "hasOwnProperty",
  ]) {
    const result = makeClientSafeAction({
      ...privateAction,
      action,
    });

    assert.equal(
      result.action,
      "Confirm the next revision step"
    );

    assert.doesNotMatch(
      JSON.stringify(result),
      /PRIVATE_/
    );
  }
});

test("missing or malformed action names receive safe fallback text", () => {
  const { makeClientSafeAction } = createScenario();

  for (const input of [
    null,
    undefined,
    {},
    { action: null },
    { action: 123 },
    { action: {} },
  ]) {
    const result = makeClientSafeAction(input);

    assert.equal(
      result.action,
      "Confirm the next revision step"
    );

    assert.equal(result.priority, "Review");
  }
});

test("producer mode preserves original recommendations without mutation", () => {
  const actions = [privateAction];
  const before = JSON.stringify(actions);

  const {
    buildActionPlanForTone,
  } = createScenario(actions);

  const producer = buildActionPlanForTone(
    null,
    "producer"
  );

  assert.equal(producer, actions);

  assert.equal(
    producer[0].detail,
    "PRIVATE_LISTENING_ASSESSMENT"
  );

  buildActionPlanForTone(null, "client");

  assert.equal(JSON.stringify(actions), before);
});

test("client action plan export excludes unknown private recommendations", () => {
  const {
    buildClientActionPlanText,
  } = createScenario([privateAction]);

  const output = buildClientActionPlanText(
    {
      projectName: "Synthetic Privacy Test",
      clientName: "Test Client",
    },
    null
  );

  assert.match(output, /SOULFRAME CLIENT ACTION PLAN/);
  assert.match(output, /Synthetic Privacy Test/);
  assert.match(output, /Confirm the next revision step/);

  assert.doesNotMatch(output, /PRIVATE_/);
  assert.doesNotMatch(output, /a{64}/);
  assert.doesNotMatch(output, /sha256/);
});