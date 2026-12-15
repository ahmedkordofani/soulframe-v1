const analysisLabels = {
  complete: "Complete",
  partial: "Comparison incomplete",
  waiting: "Awaiting analysis",
};

const outcomeLabels = [
  ["improved", "Improved"],
  ["partially-improved", "Partially improved"],
  ["unchanged", "Unchanged"],
  ["worsened", "Worsened"],
  ["inconclusive", "Inconclusive"],
];

export default function ProducerIntelligencePanel({ guidance, reviewMode }) {
  if (!guidance?.applicable || !guidance.summary) return null;

  const summary = guidance.summary;
  const comparisonMode = reviewMode === "compare";

  const metrics = [
    ["Confirmed observations", summary.observationCount],
    ["Recorded open tasks", summary.recordedOpenTaskCount],
    ["Recorded verified tasks", summary.recordedProgress.verified],
  ];

  if (comparisonMode) {
    metrics.push(
      ["Current comparisons", summary.comparisons.current],
      ["Historical / unconfirmed comparisons", summary.comparisons.notCurrent],
      ["Observations without comparisons", summary.comparisons.missing]
    );
  }

  return (
    <section
      aria-label="Producer Intelligence"
      className="space-y-5 rounded-3xl border border-zinc-800 bg-zinc-950 p-6 text-zinc-100"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold">
            Producer Intelligence
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-zinc-400">
            Workflow guidance derived from available technical
            and producer-confirmed evidence.
          </p>
        </div>
        <span className="rounded-full border border-zinc-700 px-3 py-1 text-xs text-zinc-400">
          Private workspace
        </span>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
        <span className="text-sm text-zinc-400">
          Required technical analysis
        </span>
        <span className="text-sm font-semibold">
          {guidance.recordingIntegrityBlocked
            ? "Recording integrity issue"
            : analysisLabels[guidance.analysisState] ?? "Awaiting analysis"}
        </span>
      </div>

      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {metrics.map(([label, value]) => (
          <div
            key={label}
            className="rounded-2xl border border-zinc-800 bg-black p-4"
          >
            <dt className="text-xs text-zinc-400">{label}</dt>
            <dd className="mt-2 text-2xl font-semibold">{value}</dd>
          </div>
        ))}
      </dl>

      {comparisonMode ? (
        <div className="rounded-2xl border border-zinc-800 bg-black p-4">
          <h3 className="text-sm font-semibold">
            Current listening outcomes
          </h3>
          <p className="mt-2 text-xs leading-relaxed text-zinc-400">
            Only saved comparisons with both recording fingerprints
            matched are counted here.
          </p>
          <dl className="mt-4 space-y-3">
            {outcomeLabels.map(([key, label]) => (
              <div
                key={key}
                className="flex items-center justify-between gap-3 text-sm"
              >
                <dt className="text-zinc-400">{label}</dt>
                <dd className="font-semibold">
                  {summary.comparisons.currentOutcomes[key]}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      ) : null}

      {comparisonMode && guidance.analysisState === "complete" &&
        !guidance.recordingIntegrityBlocked && summary.comparisonTaskAlignment ? (
        <div className="rounded-2xl border border-zinc-800 bg-black p-4">
          <h3 className="text-sm font-semibold">Revision progress and listening evidence</h3>
          <p className="mt-2 text-xs leading-relaxed text-zinc-400">
            These counts compare recorded task progress with saved listening
            outcomes for the matched recording pair. Neither changes the other.
          </p>
          <dl className="mt-4 space-y-3 text-sm">
            {[
              ["Recorded verified tasks without a current comparison", summary.comparisonTaskAlignment.verifiedWithoutCurrentComparison],
              ["Recorded verified tasks with an outcome requiring review", summary.comparisonTaskAlignment.verifiedWithCurrentReviewOutcome],
              ["Open tasks with an improved listening outcome", summary.comparisonTaskAlignment.openWithCurrentImprovedOutcome],
            ].map(([label, value]) => (
              <div key={label} className="flex items-center justify-between gap-3">
                <dt className="text-zinc-400">{label}</dt>
                <dd className="font-semibold">{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      ) : null}

      <div>
        <h3 className="font-semibold">Recommended next actions</h3>

        <ol className="mt-3 space-y-3">
          {guidance.recommendations.map((item, index) => (
            <li
              key={item.id}
              className="flex items-start gap-3 rounded-2xl border border-zinc-800 bg-black p-4"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-zinc-800 text-xs font-semibold">
                {index + 1}
              </span>
              <div>
                <h4 className="text-sm font-semibold">{item.title}</h4>
                <p className="mt-1 text-sm leading-relaxed text-zinc-400">
                  {item.detail}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </div>

      <div className="border-t border-zinc-800 pt-4">
        <p className="text-xs leading-relaxed text-zinc-400">
          Recorded task progress is not bound to recording
          fingerprints. Matching fingerprints establish recording
          identity, not musical improvement.
        </p>
        <p className="mt-2 text-xs leading-relaxed text-zinc-400">
          This private guidance does not change revision progress,
          listening conclusions or delivery approval.
          Producer listening and approval are still required.
        </p>
      </div>
    </section>
  );
}
