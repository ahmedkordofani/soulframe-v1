import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  buildV42GenreRecommendationProfile,
  buildV42GenreRecommendationText,
  buildV42PathSpecificReportSections,
  buildV42PathSpecificReportText,
  buildV42ToneOptions,
  buildV42SmarterReportText,
  buildV42SmartReportComposerText,
  buildV42ReportOutputPack,
} from "../src/report/reportBuilders.js";

const ready = {
  status: "Ready",
  brightness: "Balanced",
  textureStability: "Stable",
  dynamics: "Moderate",
  clippingRisk: "Low",
  sampleRate: 48000,
  channels: 2,
};

test("all genre and report-path profiles retain listening boundaries", () => {
  const profiles = [
    ["General music", "Vocal Humanization Report"],
    ["General music", "Instrumental Humanization Report"],
    ["General music", "Before / After Report"],
    ["Hip-Hop / Rap", "General Report"],
    ["R&B / Soul", "General Report"],
    ["Electronic / EDM", "General Report"],
    ["Rock", "General Report"],
    ["Cinematic / Score", "General Report"],
    ["General music", "General Report"],
  ];

  for (const [genre, path] of profiles) {
    for (const analysis of [null, ready]) {
      const result = buildV42GenreRecommendationProfile(
        genre, path, analysis
      );

      assert.equal(result.musicalMoves.length, 3);

      assert.match(
        result.guidanceNote,
        /suggested listening objectives/
      );

      assert.match(
        result.guidanceNote,
        /not detected musical defects or evidence of AI origin/
      );

      assert.match(
        result.guidanceNote,
        /Producer listening and approval are required/
      );

      assert.doesNotMatch(
        JSON.stringify(result.musicalMoves),
        /Remove brittle AI shimmer|Soften harsh generated sibilance|most obvious artificial texture/
      );

      if (!analysis) {
        assert.equal(result.priority, "Waiting for analysis");
      }
    }
  }
});

test("before-after genre guidance does not presume improvement", () => {
  const profile = buildV42GenreRecommendationProfile(
    "General music",
    "Before / After Report",
    ready
  );

  assert.match(
    profile.clientAngle,
    /without presuming musical improvement/
  );

  assert.match(
    profile.listeningLens,
    /Assess delivery readiness separately/
  );
});

test("path-specific comparisons require producer listening", () => {
  const sections = buildV42PathSpecificReportSections(
    "Before / After Report",
    "General music",
    ready
  );

  assert.equal(
    sections[0].title,
    "Producer Listening Comparison"
  );

  assert.match(
    sections[0].purpose,
    /without assuming improvement/
  );

  assert.match(
    sections[0].reportFocus,
    /producer-confirmed changes/
  );
});

test("vocal guidance does not establish recording origin", () => {
  const sections = buildV42PathSpecificReportSections(
    "Vocal Humanization Report",
    "R&B / Soul",
    ready
  );

  assert.equal(sections[0].title, "Vocal Realism");

  assert.match(
    sections[1].purpose,
    /without treating subjective impressions as proof of AI origin/
  );
});

test("legacy guidance exports carry explicit evidence qualifications", () => {
  const genre = buildV42GenreRecommendationText(
    undefined, "draft", ready
  );

  const path = buildV42PathSpecificReportText(
    undefined, "draft", ready
  );

  for (const output of [genre, path]) {
    assert.match(output, /suggested listening objectives/i);
    assert.match(
      output,
      /Producer listening and approval are required/
    );
  }

  const router = buildV42SmarterReportText(
    undefined, "draft", ready
  );

  assert.match(
    router,
    /Humanization review priority \(heuristic\)/
  );

  const composer = buildV42SmartReportComposerText(
    undefined, "draft", ready, null
  );

  assert.match(composer, /TECHNICAL REVIEW GUIDANCE/);
  assert.doesNotMatch(composer, /CONFIDENCE LINE/);

  const pack = buildV42ReportOutputPack(
    undefined, "draft", ready, null
  );

  assert.match(pack.producerBrief, /preparation checks only/);

  const tone = buildV42ToneOptions("General Report");

  assert.match(
    tone.find((item) => item.label === "Encouraging").use,
    /available evidence and possible next steps/
  );
});

test("visible report labels match the evidence policy", () => {
  const app = readFileSync(
    new URL("../src/App.jsx", import.meta.url),
    "utf8"
  );

  assert.ok(app.includes(
    "Technical review priority: {context.difficulty.label}"
  ));

  assert.ok(app.includes(
    ">Client Summary Draft</p>"
  ));

  assert.ok(app.includes("{profile.guidanceNote}"));

  assert.ok(app.includes(
    '${summary.handoffScore}/100 (preparation checks only)'
  ));

  assert.ok(!app.includes(
    ">Client-Ready Summary</p>"
  ));
});
