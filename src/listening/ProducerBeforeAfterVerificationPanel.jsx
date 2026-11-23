import { useRef, useState } from "react";
import {
  getRecordingReconnectionStatus,
  isAudioFingerprintReady,
} from "./recordingReconnection.js";

import {
  buildProducerRevisionTasks,
} from "./producerRevisionTasks.js";

import {
  parseObservationTimestamp,
} from "./producerObservations.js";

import {
  createProducerBeforeAfterVerification,
  getProducerBeforeAfterVerification,
  REVISION_COMPARISON_OUTCOMES,
} from "./producerBeforeAfterVerification.js";

const OUTCOME_LABELS = {
  improved: "Improved",
  "partially-improved": "Partially Improved",
  unchanged: "Unchanged",
  worsened: "Worsened",
  inconclusive: "Inconclusive",
};

const RECONNECTION_MESSAGES = {
  "metadata-match": "Filename and size match the saved reference.",
  "fingerprint-match": "SHA-256 fingerprint matches the saved recording.",
  "fingerprint-mismatch": "SHA-256 fingerprint differs. Saved assessment preserved.",
  "fingerprint-pending": "Fingerprint calculation is still running.",
  "fingerprint-unavailable": "Fingerprint unavailable. Cannot verify this recording.",
  "fingerprint-invalid-reference": "Saved fingerprint is invalid.",
  "metadata-mismatch": "Recording metadata differs. Saved assessment preserved.",
  "not-loaded": "Not connected. Select this recording in Before / After mode.",
  "no-saved-reference": "No saved recording reference.",
};
function RecordingPlayer({
  title,
  url,
  metadata,
  timestamp,
}) {
  const audioRef = useRef(null);

  function jumpToObservation() {
    const seconds = parseObservationTimestamp(timestamp);
    const audio = audioRef.current;

    if (!audio || seconds === null) return;

    // Begin three seconds before the producer's observation.
    audio.currentTime = Math.max(0, seconds - 3);

    const playback = audio.play();

    if (playback && typeof playback.catch === "function") {
      playback.catch(() => {
        // The native audio controls remain available.
      });
    }
  }

  return (
    <div className="rounded-2xl border border-zinc-800 bg-black p-4">
      <h4 className="font-semibold text-zinc-100">{title}</h4>

      <p className="mt-2 break-all text-xs text-zinc-400">
        {metadata?.name || "No recording selected"}
      </p>

      {url ? (
        <>
          <audio
            ref={audioRef}
            controls
            preload="metadata"
            src={url}
            className="mt-4 w-full"
            aria-label={title}
          />

          <button
            type="button"
            onClick={jumpToObservation}
            className="mt-3 rounded-xl border border-zinc-700 px-3 py-2 text-sm text-zinc-200 hover:bg-zinc-900"
          >
            Play near {timestamp}
          </button>
        </>
      ) : (
        <p className="mt-4 text-sm text-zinc-500">
          Upload this recording to enable listening.
        </p>
      )}
    </div>
  );
}

function VerificationEditor({
  task,
  observations,
  existing,
  originalUrl,
  revisedUrl,
  originalMetadata,
  revisedMetadata,
  onVerificationChange,
}) {
  const [beforeNote, setBeforeNote] = useState(
    existing?.beforeNote ?? ""
  );

  const [afterNote, setAfterNote] = useState(
    existing?.afterNote ?? ""
  );

  const [outcome, setOutcome] = useState(
    existing?.outcome ?? "inconclusive"
  );

  const [confirmed, setConfirmed] = useState(false);
  const [message, setMessage] = useState("");

  const originalConnection = existing
    ? getRecordingReconnectionStatus(
        existing.originalAudio, originalMetadata, originalUrl
      )
    : "no-saved-reference";

  const revisedConnection = existing
    ? getRecordingReconnectionStatus(
        existing.revisedAudio, revisedMetadata, revisedUrl
      )
    : "no-saved-reference";

  const fingerprintsReady =
    isAudioFingerprintReady(originalMetadata) &&
    isAudioFingerprintReady(revisedMetadata);
  const savedRecordingMatch = !existing || (
    ["metadata-match", "fingerprint-match"].includes(originalConnection) &&
    ["metadata-match", "fingerprint-match"].includes(revisedConnection)
  );

  const recordingsReady = Boolean(
    originalUrl &&
    revisedUrl &&
    originalMetadata?.name &&
    revisedMetadata?.name &&
    Number.isSafeInteger(originalMetadata?.size) &&
    originalMetadata.size > 0 &&
    Number.isSafeInteger(revisedMetadata?.size) &&
    revisedMetadata.size > 0
  );

  const canSave = Boolean(
    recordingsReady &&
    fingerprintsReady &&
    savedRecordingMatch &&
    confirmed &&
    beforeNote.trim() &&
    afterNote.trim() &&
    typeof onVerificationChange === "function"
  );

  function saveVerification() {
    if (!canSave) return;

    try {
      const record = createProducerBeforeAfterVerification(
        {
          observationId: task.id,
          originalAudio: {
            name: originalMetadata.name,
            size: originalMetadata.size,
            sha256: originalMetadata.sha256,
          },
          revisedAudio: {
            name: revisedMetadata.name,
            size: revisedMetadata.size,
            sha256: revisedMetadata.sha256,
          },
          beforeNote,
          afterNote,
          outcome,
          confirmedByProducer: true,
        },
        observations,
        {
          confirmedAt: new Date().toISOString(),
        }
      );

      onVerificationChange(record);

      setMessage("Producer comparison recorded.");
      setConfirmed(false);
    } catch (error) {
      setMessage(error.message || "Could not record comparison.");
    }
  }

  return (
    <div className="mt-5 space-y-5">
      <div className="rounded-2xl border border-zinc-800 bg-black p-4">
        <p className="text-sm font-medium text-zinc-100">
          Original listening observation
        </p>

        <p className="mt-2 text-sm text-zinc-300">
          {task.timestamp} · {task.category} · {task.severity}
        </p>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <RecordingPlayer
          title="Original AI Draft"
          url={originalUrl}
          metadata={originalMetadata}
          timestamp={task.timestamp}
        />

        <RecordingPlayer
          title="Humanized Revision"
          url={revisedUrl}
          metadata={revisedMetadata}
          timestamp={task.timestamp}
        />
      </div>

      {existing ? (
        <div
          role="status"
          className="rounded-xl border border-zinc-700 bg-zinc-900 p-4 text-sm text-zinc-300"
        >
          <p className="font-semibold text-zinc-100">
            Saved Audio Reconnection
          </p>
          <p className="mt-2">
            Original: {RECONNECTION_MESSAGES[originalConnection]}
          </p>
          <p>
            Revised: {RECONNECTION_MESSAGES[revisedConnection]}
          </p>
          <p className="mt-2 break-all text-xs text-zinc-400">
            Saved original: {existing.originalAudio.name}
          </p>
          <p className="break-all text-xs text-zinc-400">
            Saved revision: {existing.revisedAudio.name}
          </p>
          {originalConnection === "fingerprint-match" &&
          revisedConnection === "fingerprint-match" ? (
            <p className="mt-2 text-xs text-emerald-300">
              Both recordings match their saved SHA-256 fingerprints.
              This confirms file-content integrity against the saved
              references, not musical improvement. Listening conclusions
              remain producer judgments.
            </p>
          ) : (
            <p className="mt-2 text-xs text-amber-300">
              Audio identity is not fully fingerprint-verified.
              Matching filenames and sizes alone cannot establish
              file identity. Existing producer evidence is preserved.
            </p>
          )}
        </div>
      ) : null}
      {recordingsReady && !fingerprintsReady ? (
        <p className="text-sm text-amber-300">
          SHA-256 fingerprinting is pending or unavailable.
          Recording a new comparison requires fingerprints
          for both audio files.
        </p>
      ) : null}
      {!recordingsReady ? (
        <p className="text-sm text-amber-300">
          Upload both recordings in Before / After mode before
          confirming a listening comparison.
        </p>
      ) : null}

      <div>
        <label
          htmlFor={`before-${task.id}`}
          className="block text-sm font-medium text-zinc-200"
        >
          What did you hear in the original?
        </label>

        <textarea
          id={`before-${task.id}`}
          value={beforeNote}
          onChange={(event) => {
            setBeforeNote(event.target.value);
            setMessage("");
          }}
          maxLength={2000}
          rows={3}
          placeholder="Describe the issue before the revision."
          className="mt-2 w-full rounded-xl border border-zinc-700 bg-black p-3 text-sm text-zinc-100"
        />
      </div>

      <div>
        <label
          htmlFor={`after-${task.id}`}
          className="block text-sm font-medium text-zinc-200"
        >
          What did you hear in the revised recording?
        </label>

        <textarea
          id={`after-${task.id}`}
          value={afterNote}
          onChange={(event) => {
            setAfterNote(event.target.value);
            setMessage("");
          }}
          maxLength={2000}
          rows={3}
          placeholder="Describe the result of the correction."
          className="mt-2 w-full rounded-xl border border-zinc-700 bg-black p-3 text-sm text-zinc-100"
        />
      </div>

      <div>
        <label
          htmlFor={`outcome-${task.id}`}
          className="block text-sm font-medium text-zinc-200"
        >
          Your listening conclusion
        </label>

        <select
          id={`outcome-${task.id}`}
          value={outcome}
          onChange={(event) => {
            setOutcome(event.target.value);
            setMessage("");
          }}
          className="mt-2 w-full rounded-xl border border-zinc-700 bg-black p-3 text-sm text-zinc-100"
        >
          {REVISION_COMPARISON_OUTCOMES.map((value) => (
            <option key={value} value={value}>
              {OUTCOME_LABELS[value]}
            </option>
          ))}
        </select>
      </div>

      <label className="flex items-start gap-3 text-sm text-zinc-300">
        <input
          type="checkbox"
          checked={confirmed}
          onChange={(event) => setConfirmed(event.target.checked)}
          className="mt-1"
        />

        <span>
          I personally listened to both recordings and confirm
          that these notes reflect my own assessment.
        </span>
      </label>

      <button
        type="button"
        onClick={saveVerification}
        disabled={!canSave}
        className="rounded-xl bg-white px-5 py-3 text-sm font-semibold text-black disabled:cursor-not-allowed disabled:opacity-40"
      >
        Record Producer Comparison
      </button>

      {message ? (
        <p role="status" className="text-sm text-zinc-300">
          {message}
        </p>
      ) : null}

      {existing ? (
        <div className="rounded-xl border border-zinc-800 bg-black p-4">
          <p className="text-sm font-semibold text-zinc-100">
            Previously recorded assessment
          </p>

          <p className="mt-2 text-sm text-zinc-300">
            {OUTCOME_LABELS[existing.outcome] || existing.outcome}
          </p>

          <p className="mt-2 text-xs text-zinc-500">
            Original: {existing.originalAudio.name}
          </p>

          <p className="text-xs text-zinc-500">
            Revised: {existing.revisedAudio.name}
          </p>
        </div>
      ) : null}
    </div>
  );
}

export default function ProducerBeforeAfterVerificationPanel({
  reviewMode,
  observations = [],
  verifications = [],
  originalUrl = "",
  revisedUrl = "",
  originalMetadata = null,
  revisedMetadata = null,
  onVerificationChange,
}) {
  const [selectedId, setSelectedId] = useState("");

  if (reviewMode !== "compare") return null;

  const tasks = buildProducerRevisionTasks(observations);
  const selectedTask =
    tasks.find((task) => task.id === selectedId) || tasks[0];

  return (
    <section className="rounded-3xl border border-zinc-800 bg-zinc-950 p-6">
      <h2 className="text-2xl font-semibold text-zinc-100">
        Producer Before/After Verification
      </h2>

      <p className="mt-2 text-sm text-zinc-400">
        Compare what you actually hear before and after a revision.
        Automated measurements do not prove musical improvement.
      </p>

      {!selectedTask ? (
        <p className="mt-5 text-sm text-zinc-400">
          Add a producer-confirmed listening observation before
          recording a revision comparison.
        </p>
      ) : (
        <>
          <label
            htmlFor="v68-observation-select"
            className="mt-5 block text-sm font-medium text-zinc-200"
          >
            Listening observation
          </label>

          <select
            id="v68-observation-select"
            value={selectedTask.id}
            onChange={(event) => setSelectedId(event.target.value)}
            className="mt-2 w-full rounded-xl border border-zinc-700 bg-black p-3 text-sm text-zinc-100"
          >
            {tasks.map((task) => (
              <option key={task.id} value={task.id}>
                {task.timestamp} - {task.category} - {task.severity}
              </option>
            ))}
          </select>

          <VerificationEditor
            key={selectedTask.id}
            task={selectedTask}
            observations={observations}
            existing={getProducerBeforeAfterVerification(
              verifications,
              observations,
              selectedTask.id
            )}
            originalUrl={originalUrl}
            revisedUrl={revisedUrl}
            originalMetadata={originalMetadata}
            revisedMetadata={revisedMetadata}
            onVerificationChange={onVerificationChange}
          />
        </>
      )}

      <p className="mt-5 text-xs text-zinc-500">
        Private producer evidence. Recording references contain
        filenames and sizes only; audio files are not saved in
        comparison records. Recording a conclusion does not
        automatically mark the revision as Verified.
      </p>
    </section>
  );
}