import { useImperativeHandle, useRef, useState } from "react";
import { buildLocalizedObservationDraft, isLocalizedDraftCurrent } from "./localizedObservationDraft.js";
import { getProducerGuidedContinuation } from "./producerWorkflowGuidance.js";
import {
  createProducerObservation,
  OBSERVATION_CATEGORIES,
  OBSERVATION_SEVERITIES,
} from "./producerObservations.js";

export default function ProducerListeningReviewPanel({
  observations = [],
  onChange,
  artifactReference = [],
  listeningRecommendation = null,
  nextAction = null,
  localizedDraftRef = null,
  localizedReviewMode = "draft",
  localizedOriginalAnalysis = null,
  localizedOriginalUrl = "",
}) {
  const [timestamp, setTimestamp] = useState("");
  const [category, setCategory] = useState("Vocals");
  const [severity, setSeverity] = useState("Moderate");
  const [observation, setObservation] = useState("");
  const [suggestedAction, setSuggestedAction] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState("");
  const correctionInput = useRef(null);
  const observationInput = useRef(null);
  const [localizedBinding, setLocalizedBinding] = useState(null);
  const staleLocalizedDraft = localizedBinding !== null && !isLocalizedDraftCurrent(
    localizedBinding, localizedReviewMode, localizedOriginalAnalysis, localizedOriginalUrl,
  );

  function focusObservationForm() {
    const form = document.getElementById("guided-observation-form");
    form?.focus({ preventScroll: true });
    form?.scrollIntoView({ block: "start" });
  }

  function applyLocalizedSelection(selection) {
    if (staleLocalizedDraft) {
      focusObservationForm();
      return;
    }
    const result = buildLocalizedObservationDraft({
      reviewMode: localizedReviewMode,
      analysis: localizedOriginalAnalysis,
      audioUrl: localizedOriginalUrl,
      selection,
      timestamp,
      observation,
      suggestedAction,
      confirmed,
    });
    if (result.status !== "ready") {
      setError(result.status === "occupied"
        ? "Your existing observation draft is kept. Finish it or clear the timestamp, note, repair and confirmation before using another passage."
        : "This passage is no longer available for the original draft.");
      focusObservationForm();
      return;
    }
    setTimestamp(result.timestamp);
    setSuggestedAction(result.suggestedAction);
    setLocalizedBinding(result.binding);
    setConfirmed(false);
    setError("");
    observationInput.current?.focus({ preventScroll: true });
    observationInput.current?.scrollIntoView({ block: "center" });
  }

  useImperativeHandle(localizedDraftRef, () => ({ usePassage: applyLocalizedSelection }));

  function discardLocalizedDraft() {
    setTimestamp("");
    setObservation("");
    setSuggestedAction("");
    setConfirmed(false);
    setLocalizedBinding(null);
    setError("");
  }

  function applyCorrectionSuggestion(text) {
    if (!listeningRecommendation || suggestedAction !== "" ||
        typeof text !== "string" || !text.trim() || text.length > 2000) return;
    setSuggestedAction(text);
    correctionInput.current?.focus();
  }

  const entries = Array.isArray(observations) ? observations : [];
  const continuation = getProducerGuidedContinuation(nextAction);

  function handleSubmit(event) {
    event.preventDefault();
    if (staleLocalizedDraft) {
      setError("The recording or review mode changed. Discard this suggested draft before submitting.");
      return;
    }
    try {
      if (typeof onChange !== "function") {
        throw new Error("Observation storage is not connected.");
      }

      if (!globalThis.crypto?.randomUUID) {
        throw new Error("Secure observation IDs are unavailable.");
      }

      const record = createProducerObservation(
        {
          timestamp,
          category,
          severity,
          observation,
          suggestedAction,
          confirmedByProducer: confirmed,
        },
        {
          id: globalThis.crypto.randomUUID(),
          createdAt: new Date().toISOString(),
        }
      );

      onChange([...entries, record]);

      setTimestamp("");
      setObservation("");
      setSuggestedAction("");
      setConfirmed(false);
      setLocalizedBinding(null);
      setError("");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save observation.");
    }
  }

  function removeObservation(id) {
    if (typeof onChange !== "function") {
      setError("Observation storage is not connected.");
      return;
    }

    onChange(entries.filter((entry) => entry.id !== id));
    setError("");
  }

  return (
    <section className="rounded-3xl border border-zinc-800 bg-zinc-950 p-6">
      <h2 className="text-2xl font-semibold text-zinc-100">
        Producer Listening Review
      </h2>

      <p className="mt-2 text-sm leading-6 text-zinc-400">
        Document issues you personally hear. Automated suggestions are
        not confirmed findings.
      </p>

      {Array.isArray(artifactReference) && artifactReference.length > 0 ? (
        <details className="mt-4 rounded-2xl border border-zinc-800 bg-black p-4">
          <summary className="cursor-pointer rounded-lg text-sm font-semibold text-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-200">
            Not sure what to listen for? Common AI music artifacts
          </summary>
          <p className="mt-3 text-sm leading-6 text-zinc-400">
            These are listening reference examples, not detected findings about your recording.
            Try a correction only if it serves the music.
          </p>
          <ul className="mt-3 divide-y divide-zinc-800">
            {artifactReference.map((artifact) => (
              <li key={artifact.name} className="py-3">
                <h3 className="text-sm font-semibold text-zinc-100">{artifact.name}</h3>
                <p className="mt-1 text-sm leading-6 text-zinc-300">{artifact.description}</p>
                <p className="mt-1 text-sm leading-6 text-zinc-400">
                  <span className="font-medium text-zinc-200">Try: </span>{artifact.fix}
                </p>
                {listeningRecommendation ? (
                  <button
                    type="button"
                    disabled={suggestedAction !== ""}
                    onClick={() => applyCorrectionSuggestion(artifact.fix)}
                    className="mt-2 rounded-lg border border-zinc-700 px-3 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-900 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Use {artifact.name} correction
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      <form id="guided-observation-form" tabIndex={-1} onSubmit={handleSubmit} className="mt-6 scroll-mt-4 space-y-4 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-200">
        {localizedBinding ? (
          <div className="rounded-xl border border-zinc-700 bg-black p-3 text-sm leading-6">
            {staleLocalizedDraft ? (
              <p role="alert" className="text-red-300">The recording or review mode changed. This suggested draft cannot be submitted for the current recording. Discard it before starting a new observation.</p>
            ) : (
              <p className="text-zinc-300">Timestamp and suggested repair filled from your selected passage. The form uses whole seconds. Listen, edit the repair if needed, and describe what you personally heard.</p>
            )}
            <button type="button" onClick={discardLocalizedDraft} className="mt-2 rounded-lg border border-zinc-700 px-3 py-2 text-sm text-zinc-200 hover:bg-zinc-900">
              Discard unsaved suggested draft
            </button>
          </div>
        ) : null}
        <div className="grid gap-4 sm:grid-cols-3">
          <label className="text-sm text-zinc-300">
            Timestamp
            <input
              type="text"
              required
              value={timestamp}
              onChange={(event) => setTimestamp(event.target.value)}
              placeholder="01:24"
              className="mt-2 w-full rounded-xl border border-zinc-700 bg-black p-3 text-zinc-100"
            />
          </label>

          <label className="text-sm text-zinc-300">
            Category
            <select
              value={category}
              onChange={(event) => setCategory(event.target.value)}
              className="mt-2 w-full rounded-xl border border-zinc-700 bg-black p-3 text-zinc-100"
            >
              {OBSERVATION_CATEGORIES.map((item) => (
                <option key={item} value={item}>{item}</option>
              ))}
            </select>
          </label>

          <label className="text-sm text-zinc-300">
            Severity
            <select
              value={severity}
              onChange={(event) => setSeverity(event.target.value)}
              className="mt-2 w-full rounded-xl border border-zinc-700 bg-black p-3 text-zinc-100"
            >
              {OBSERVATION_SEVERITIES.map((item) => (
                <option key={item} value={item}>{item}</option>
              ))}
            </select>
          </label>
        </div>

        <label className="block text-sm text-zinc-300">
          What did you hear?
          <textarea
            ref={observationInput}
            required
            rows={3}
            maxLength={2000}
            value={observation}
            onChange={(event) => setObservation(event.target.value)}
            placeholder="Describe the issue you heard while listening."
            className="mt-2 w-full rounded-xl border border-zinc-700 bg-black p-3 text-zinc-100"
          />
        </label>

        {listeningRecommendation ? (
          <div className="space-y-2">
            <button
              type="button"
              disabled={suggestedAction !== ""}
              onClick={() => applyCorrectionSuggestion(listeningRecommendation.correction)}
              className="rounded-xl border border-zinc-700 bg-black px-4 py-2 text-sm font-semibold text-zinc-100 hover:bg-zinc-900 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Use suggested correction
            </button>
            <p className="text-xs leading-5 text-zinc-400">
              {suggestedAction !== ""
                ? "Your correction is kept. Clear it first if you want to use another suggestion."
                : "Only fills your editable correction. You still decide what you actually heard."}
            </p>
          </div>
        ) : null}

        <label className="block text-sm text-zinc-300">
          Suggested correction
          <textarea
            ref={correctionInput}
            required
            rows={3}
            maxLength={2000}
            value={suggestedAction}
            onChange={(event) => setSuggestedAction(event.target.value)}
            placeholder="Describe the production action to try."
            className="mt-2 w-full rounded-xl border border-zinc-700 bg-black p-3 text-zinc-100"
          />
        </label>

        <label className="flex items-start gap-3 text-sm text-zinc-300">
          <input
            type="checkbox"
            checked={confirmed}
            disabled={staleLocalizedDraft}
            onChange={(event) => setConfirmed(event.target.checked)}
            className="mt-1"
          />
          <span>
            I personally listened to the recording and confirm
            that this observation reflects what I heard.
          </span>
        </label>

        {error ? (
          <p role="alert" className="text-sm text-red-300">{error}</p>
        ) : null}

        <button
          type="submit"
          disabled={!confirmed || staleLocalizedDraft}
          className="rounded-xl bg-white px-5 py-3 font-semibold text-black disabled:cursor-not-allowed disabled:opacity-40"
        >
          Add Confirmed Observation
        </button>
      </form>

      {continuation ? (
        <section aria-label="Continue your humanization review" className="mt-6 rounded-2xl border border-zinc-700 bg-black p-4">
          <h3 className="text-lg font-semibold text-zinc-100">{continuation.title}</h3>
          <p className="mt-2 text-sm leading-6 text-zinc-300">{continuation.detail}</p>
          <button
            type="button"
            className="mt-4 w-full rounded-xl bg-white px-4 py-3 text-sm font-semibold text-black hover:bg-zinc-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-200 sm:w-auto"
            onClick={() => {
              const target = document.getElementById(continuation.target);
              target?.focus({ preventScroll: true });
              target?.scrollIntoView({ block: "start" });
            }}
          >
            {continuation.label}
          </button>
        </section>
      ) : null}

      <div className="mt-8 space-y-3">
        <h3 className="font-semibold text-zinc-100">
          Confirmed Listening Observations ({entries.length})
        </h3>

        {entries.length === 0 ? (
          <p className="text-sm text-zinc-500">
            No producer-confirmed observations recorded yet.
          </p>
        ) : (
          entries.map((entry) => (
            <article
              key={entry.id}
              className="rounded-2xl border border-zinc-800 bg-black p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm font-semibold text-zinc-100">
                  {Math.floor(entry.timestampSeconds / 60)}:
                  {String(entry.timestampSeconds % 60).padStart(2, "0")}
                  {" · "}{entry.category}{" · "}{entry.severity}
                </p>

                <button
                  type="button"
                  onClick={() => removeObservation(entry.id)}
                  className="text-sm text-zinc-400 hover:text-white"
                >
                  Remove
                </button>
              </div>

              <p className="mt-3 text-sm text-zinc-200">
                {entry.observation}
              </p>

              <p className="mt-2 text-sm text-zinc-400">
                Suggested correction: {entry.suggestedAction}
              </p>

              <p className="mt-3 text-xs text-zinc-500">
                Producer-confirmed listening evidence
              </p>
            </article>
          ))
        )}
      </div>
    </section>
  );
}