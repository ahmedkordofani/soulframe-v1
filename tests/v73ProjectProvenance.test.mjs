import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

import {
  defaultProjectSession,
} from "../src/core/projectDefaults.js";

import {
  buildSavedProjectRecord,
  buildSavedProjectsBackup,
  parseSavedProjectsBackup,
} from "../src/session/sessionStorage.js";

import {
  getReportEvidenceContext,
} from "../src/report/reportEvidenceContext.js";

const hookSource = readFileSync(
  new URL("../src/session/useProjectSessions.js", import.meta.url),
  "utf8"
);

const appSource = readFileSync(
  new URL("../src/App.jsx", import.meta.url),
  "utf8"
);

const hookStart = hookSource.indexOf(
  "export function useProjectSessions("
);

assert.ok(hookStart >= 0);

const demoPresets = {
  sample: {
    projectSession: {
      projectName: "Sample Demo",
      projectOrigin: "project",
    },
    reviewMode: "compare",
    selectedPreset: "marcel",
  },
};

function createHarness({
  session = { ...defaultProjectSession },
  savedProjects = [],
} = {}) {
  const slots = [];
  let cursor = 0;

  const useProjectSessions = runInNewContext(
    `${hookSource.slice(hookStart).replace(
      "export function",
      "function"
    )}
    useProjectSessions`,
    {
      defaultProjectSession,
      loadSavedSession: () => session,
      loadSavedProjects: () => savedProjects,
      loadSavedSetting: (_key, fallback) => fallback,
      saveSetting: () => {},
      saveSavedProjects: () => {},
      buildSavedProjectRecord,
      parseSavedProjectsBackup,
      useEffect: () => {},
      useState(initial) {
        const index = cursor++;

        if (index >= slots.length) {
          slots[index] =
            typeof initial === "function"
              ? initial()
              : initial;
        }

        return [
          slots[index],
          (update) => {
            slots[index] =
              typeof update === "function"
                ? update(slots[index])
                : update;
          },
        ];
      },
    }
  );

  return {
    render() {
      cursor = 0;
      return useProjectSessions({ demoPresets });
    },
  };
}

test("resetting a demo creates a production session", () => {
  const harness = createHarness({
    session: {
      ...defaultProjectSession,
      projectOrigin: "demo",
    },
  });

  harness.render().resetProjectSession();

  const current = harness.render();

  assert.equal(
    current.projectSession.projectOrigin,
    "project"
  );

  assert.equal(current.reviewMode, "draft");

  assert.equal(
    getReportEvidenceContext({
      projectSession: current.projectSession,
    }).includeDemoContent,
    false
  );
});

test("applying a demo preset assigns explicit demo origin", () => {
  const harness = createHarness();

  harness.render().applyDemoPreset("sample");

  const current = harness.render();

  assert.equal(
    current.projectSession.projectOrigin,
    "demo"
  );

  assert.equal(current.reviewMode, "compare");

  assert.equal(
    getReportEvidenceContext({
      projectSession: current.projectSession,
    }).includeDemoContent,
    true
  );
});

test("saving a demo preset preserves its explicit provenance", () => {
  const harness = createHarness();

  harness.render().saveDemoPresetAsProject("sample");

  const current = harness.render();

  assert.equal(current.savedProjects.length, 1);

  assert.equal(
    current.savedProjects[0].projectSession.projectOrigin,
    "demo"
  );

  assert.equal(
    current.savedProjects[0].title,
    "Sample Demo"
  );
});

test("project snapshots and backup restoration preserve origin", () => {
  for (const origin of ["project", "demo"]) {
    const harness = createHarness({
      session: {
        ...defaultProjectSession,
        projectName: "Saved provenance test",
        projectOrigin: origin,
      },
    });

    harness.render().saveProjectSnapshot([], [], []);

    const snapshot = harness.render().savedProjects[0];

    const restored = parseSavedProjectsBackup(
      buildSavedProjectsBackup([snapshot])
    )[0];

    assert.equal(
      restored.projectSession.projectOrigin,
      origin
    );

    const reopened = createHarness({
      savedProjects: [restored],
    });

    reopened.render().loadSavedProjectSnapshot(restored.id);

    assert.equal(
      reopened.render().projectSession.projectOrigin,
      origin
    );
  }
});

test("restoring a legacy project does not infer demo provenance", () => {
  const legacy = {
    id: "legacy-project",
    projectSession: {
      projectName: "Legacy Recording",
    },
    reviewMode: "draft",
    selectedPreset: "marcel",
  };

  const harness = createHarness({
    session: {
      ...defaultProjectSession,
      projectOrigin: "demo",
    },
    savedProjects: [legacy],
  });

  harness.render().loadSavedProjectSnapshot(legacy.id);

  const current = harness.render();

  const context = getReportEvidenceContext({
    projectSession: current.projectSession,
  });

  assert.equal(context.projectOrigin, "unknown");
  assert.equal(context.includeDemoContent, false);
  assert.equal(current.selectedPreset, "marcel");
});

for (const handler of [
  "handleDraftFileChange",
  "handleHumanizedFileChange",
]) {
  test(`${handler} promotes only actual uploads to production`, () => {
    const match = appSource.match(
      new RegExp(
        `function ${handler}\\(event\\) \\{\\s*` +
        `const file = event\\.target\\.files && ` +
        `event\\.target\\.files\\[0\\];\\s*` +
        `(if \\(file\\) setProjectSession[^\\n]+;)`
      )
    );

    assert.ok(match, `Missing upload origin guard: ${handler}`);

    for (const file of [
      undefined,
      null,
      { name: "Recording.wav" },
    ]) {
      const original = {
        projectName: "Demo project",
        projectOrigin: "demo",
        producerNotes: "Preserve existing notes",
      };

      let session = original;

      runInNewContext(match[1], {
        file,
        setProjectSession: (update) => {
          session = update(session);
        },
      });

      assert.equal(
        session.projectOrigin,
        file ? "project" : "demo"
      );

      assert.equal(
        session.producerNotes,
        original.producerNotes
      );

      assert.equal(original.projectOrigin, "demo");

      assert.equal(
        getReportEvidenceContext({
          projectSession: session,
        }).includeDemoContent,
        !file
      );
    }
  });
}