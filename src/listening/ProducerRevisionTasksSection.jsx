import {
  buildPrioritizedProducerRevisionTasks,
  getProducerRevisionStatus,
} from "./producerRevisionProgress.js";
import { getProducerGuidedContinuation } from "./producerWorkflowGuidance.js";

/**
 * Producer-only presentation of human-confirmed revision tasks.
 * Does not modify any client report or export generator.
 */
export default function ProducerRevisionTasksSection({
  observations,
  mode = "actions",
  progress = [],
  onProgressChange,
  nextAction = null,
}) {
  const tasks = buildPrioritizedProducerRevisionTasks(observations, progress);

  if (!tasks.length) return null;

  const isChecklist = mode === "checklist";
  const continuation = getProducerGuidedContinuation(nextAction);

  return (
    <section
      id={isChecklist ? "guided-revision-checklist" : undefined}
      tabIndex={isChecklist ? -1 : undefined}
      className="mt-6 scroll-mt-4 rounded-2xl border border-zinc-700 bg-black p-5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-200"
      aria-label={isChecklist
        ? "Producer-confirmed revision checklist"
        : "Producer-confirmed production actions"}
    >
      <h3 className="text-lg font-semibold text-zinc-100">
        {isChecklist
          ? "Producer-Confirmed Revision Checklist"
          : "Producer-Confirmed Production Actions"}
      </h3>

      <p className="mt-2 text-sm leading-6 text-zinc-400">
        These tasks come from your confirmed listening observations,
        not automated audio findings.
      </p>

      <p className="mt-1 text-xs text-zinc-500">
        Private producer workspace guidance. Not automatically
        included in client-facing reports or exports.
      </p>

      <p className="mt-2 text-xs text-zinc-400">
        Open tasks are ordered by your assigned severity, then timestamp.
        Recorded verified tasks appear last; their relevance to the current
        recording still requires producer judgement.
      </p>

      {nextAction ? (
        <div className="mt-4 rounded-xl border border-zinc-800 bg-zinc-950 p-4">
          <p className="text-xs font-medium text-zinc-400">
            Recommended next action - private guidance
          </p>
          <p className="mt-2 text-sm font-semibold text-zinc-100">
            {nextAction.title}
          </p>
          <p className="mt-1 text-sm leading-relaxed text-zinc-400">
            {nextAction.detail}
          </p>
          {continuation && continuation.target !== "guided-revision-checklist" ? (
            <button
              type="button"
              className="mt-3 rounded-lg border border-zinc-700 px-3 py-2 text-sm font-semibold text-zinc-100 hover:bg-zinc-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-200"
              onClick={() => {
                const target = document.getElementById(continuation.target);
                target?.focus({ preventScroll: true });
                target?.scrollIntoView({ block: "start" });
              }}
            >
              {continuation.label}
            </button>
          ) : null}
        </div>
      ) : null}

      <ol className="mt-5 space-y-3">
        {tasks.map((task) => (
          <li
            key={task.id}
            className="rounded-xl border border-zinc-800 bg-zinc-950 p-4"
          >
            <p className="text-xs font-medium text-zinc-400">
              {task.timestamp} · {task.category} · {task.severity}
            </p>

            {isChecklist ? (
              <>
                <p className="mt-2 text-sm font-medium text-zinc-100">
                  Revision task: {task.action}
                </p>
                <p className="mt-2 text-xs text-zinc-400">
                  Listening evidence: {task.observation}
                </p>
              </>
            ) : (
              <>
                <p className="mt-2 text-sm text-zinc-300">
                  Heard: {task.observation}
                </p>
                <p className="mt-2 text-sm font-medium text-zinc-100">
                  Suggested production action: {task.action}
                </p>
              </>
            )}

            {typeof onProgressChange === "function" ? (
              <div className="mt-4 border-t border-zinc-800 pt-4">
                <label className="block text-xs font-medium text-zinc-300">
                  Revision progress
                  <select
                    className="mt-2 block w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-100"
                    aria-label={`Revision status: ${task.timestamp} ${task.category}`}
                    value={getProducerRevisionStatus(
                      progress,
                      observations,
                      task.id
                    ) ?? "pending"}
                    onChange={(event) => {
                      const nextStatus = event.target.value;
                      const verifying = nextStatus === "verified";

                      if (
                        verifying &&
                        !window.confirm(
                          "Confirm you listened again and personally verified this correction."
                        )
                      ) {
                        return;
                      }

                      onProgressChange(task.id, nextStatus, {
                        verifiedByProducer: verifying,
                      });
                    }}
                  >
                    <option value="pending">Pending</option>
                    <option value="in-progress">In Progress</option>
                    <option value="needs-review">Needs Review</option>
                    <option value="verified">Verified</option>
                  </select>
                </label>
                <p className="mt-2 text-xs text-zinc-500">
                  Verified means you personally checked the correction.
                </p>
              </div>
            ) : null}

            <p className="mt-3 text-xs text-zinc-500">
              Producer-confirmed listening evidence
            </p>
          </li>
        ))}
      </ol>
    </section>
  );
}