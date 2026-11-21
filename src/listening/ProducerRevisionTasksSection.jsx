import { buildProducerRevisionTasks } from "./producerRevisionTasks.js";

/**
 * Producer-only presentation of human-confirmed revision tasks.
 * Does not modify any client report or export generator.
 */
export default function ProducerRevisionTasksSection({
  observations,
  mode = "actions",
}) {
  const tasks = buildProducerRevisionTasks(observations);

  if (!tasks.length) return null;

  const isChecklist = mode === "checklist";

  return (
    <section
      className="mt-6 rounded-2xl border border-zinc-700 bg-black p-5"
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

            <p className="mt-3 text-xs text-zinc-500">
              Producer-confirmed listening evidence
            </p>
          </li>
        ))}
      </ol>
    </section>
  );
}