import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as reportBuilders from "../src/report/reportBuilders.js";
import * as readiness from "../src/report/reportReadiness.js";
import { defaultProjectSession } from "../src/core/projectDefaults.js";

const source = readFileSync(
  new URL("../src/App.jsx", import.meta.url),
  "utf8"
).replace(/\r\n/g, "\n");

const component = readFileSync(
  new URL("../src/report/ClientDeliveryExperience.jsx", import.meta.url),
  "utf8"
);

function extract(name) {
  const pattern = new RegExp(
    "^function " + name +
    "\\([^\\n]*\\{[\\s\\S]*?^\\}[ \\t]*$",
    "m"
  );

  const match = source.match(pattern);
  assert.ok(match, `Missing function: ${name}`);
  return match[0];
}

const dependencies = {
  ...reportBuilders,
  ...readiness,
  defaultProjectSession,
  sanitizeV53ReportFilename: (value) => String(value),
};

const evaluate = new Function(
  ...Object.keys(dependencies),
  [
    extract("buildV53CleanReportPreview"),
    extract("buildV53ClientDeliveryExperience"),
    extract("buildV53ClientDeliveryExperienceText"),
    "return { buildV53ClientDeliveryExperience, buildV53ClientDeliveryExperienceText };",
  ].join("\n")
);

const {
  buildV53ClientDeliveryExperience: buildDelivery,
  buildV53ClientDeliveryExperienceText: buildText,
} = evaluate(...Object.values(dependencies));

const session = {
  ...defaultProjectSession,
  projectName: "V7.5 Delivery Integrity Test",
  projectOrigin: "project",
};

const ready = {
  status: "Ready",
  peakDb: "-3.0 dB",
  brightness: "Balanced",
  textureStability: "Stable",
  dynamics: "Moderate",
  clippingRisk: "Low",
  sampleRate: 44100,
  channels: 2,
};

const silent = {
  status: "Silent recording",
  peak: 0,
  peakDb: "-Infinity dB",
  sampleRate: 44100,
  channels: 2,
};

const blockedCases = [
  ["silent original draft", "draft", silent, null],
  ["silent original comparison", "compare", silent, ready],
  ["silent revised comparison", "compare", ready, silent],
  ["both recordings silent", "compare", silent, silent],
];

for (const [name, mode, draft, edit] of blockedCases) {
  test(`${name} places delivery preparation on hold`, () => {
    const result = buildDelivery(session, mode, draft, edit);

    assert.equal(result.recordingIntegrityBlocked, true);
    assert.equal(result.deliveryStatus, "Recording integrity issue");
    assert.equal(result.readinessDisplay, "On hold");
    assert.equal(result.readinessHeading, "Delivery preparation");
    assert.ok(Number.isFinite(result.readinessScore));

    assert.deepEqual(
      result.deliverables.map((item) => item.status),
      ["Review required", "Draft only", "Integrity checks"]
    );

    assert.equal(
      result.humanCheckHeading,
      "Recording Integrity Checks"
    );

    assert.match(result.humanChecks[0], /silent/i);
    assert.match(result.clientMessage, /silent/i);
    assert.match(result.nextMove, /withheld/i);
    assert.match(result.humanChecks.join(" "), /producer/i);

    const text = buildText(session, mode, draft, edit);

    assert.match(text, /Delivery preparation: On hold/);
    assert.match(text, /RECORDING INTEGRITY CHECKS/);
    assert.match(text, /Producer Brief: Review required/);
    assert.match(text, /Client Update: Draft only/);
    assert.match(text, /Revision Checklist: Integrity checks/);

    assert.doesNotMatch(
      text,
      /(?:Producer Brief|Client Update|Revision Checklist): Ready/
    );

    assert.doesNotMatch(text, /FINAL HUMAN CHECK/);
    assert.doesNotMatch(text, /Needs another focused pass/);
    assert.doesNotMatch(text, /Readiness: \d+\/100/);
  });
}

test("missing analysis does not imply deliverable readiness", () => {
  const result = buildDelivery(session, "draft", null, null);

  assert.equal(result.recordingIntegrityBlocked, false);
  assert.equal(result.readinessDisplay, "Pending");
  assert.ok(result.deliverables.every(
    (item) => item.status !== "Ready"
  ));
});

test("partial comparison remains preliminary", () => {
  const result = buildDelivery(session, "compare", ready, null);

  assert.equal(result.readinessDisplay, "Pending");
  assert.ok(result.deliverables.every(
    (item) => item.status !== "Ready"
  ));
});

test("valid recordings retain numeric preparation scoring", () => {
  for (const [mode, draft, edit] of [
    ["draft", ready, null],
    ["compare", ready, ready],
    ["draft", ready, silent],
  ]) {
    const result = buildDelivery(session, mode, draft, edit);

    assert.equal(result.recordingIntegrityBlocked, false);
    assert.equal(
      result.readinessDisplay,
      `${result.readinessScore}/100`
    );

    assert.equal(result.humanCheckHeading, "Final Human Check");
    assert.match(result.readinessNote, /rather than an automatic approval/);

    const quality = reportBuilders.buildV42ReportQualityGate(
      session, mode, draft, edit
    );

    const handoff = reportBuilders.buildV42FinalReportHandoff(
      session, mode, draft, edit
    );

    const manifest = reportBuilders.buildV42ReportExportManifest(
      session, mode, draft, edit
    );

    const expected = Math.round(Math.min(
      100,
      quality.score * 0.45 +
      handoff.handoffScore * 0.35 +
      manifest.readyCount / Math.max(1, manifest.totalItems) * 100 * 0.20
    ));

    assert.equal(result.readinessScore, expected);
  }
});

test("valid delivery exports retain the normal human checklist", () => {
  const text = buildText(session, "draft", ready, null);

  assert.match(text, /Readiness: \d+\/100/);
  assert.match(text, /FINAL HUMAN CHECK/);
  assert.doesNotMatch(text, /RECORDING INTEGRITY CHECKS/);
});

test("delivery component uses shared presentation fields", () => {
  assert.ok(component.includes("{delivery.readinessHeading}"));
  assert.ok(component.includes("{delivery.readinessDisplay}"));
  assert.ok(component.includes("{delivery.humanCheckHeading}"));
  assert.ok(!component.includes("{delivery.readinessScore}/100"));
});

test("copy and download remain available for integrity documentation", () => {
  assert.ok(component.includes("writeText(deliveryText)"));
  assert.ok(component.includes("new Blob([deliveryText]"));
  assert.ok(component.includes("Copy Delivery Note"));
  assert.ok(component.includes("Download Delivery Note"));
});
