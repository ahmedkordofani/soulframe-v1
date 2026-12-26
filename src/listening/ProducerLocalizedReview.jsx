import { useEffect, useRef, useState } from "react";
import { getLocalizedAudioFindings, getSpectralAudioFindings, getTextureAudioFindings } from "../analysis/audioAnalysis.js";

function displayTimestamp(seconds, roundUp = false) {
  const millis = (roundUp ? Math.ceil : Math.floor)(seconds * 1000);
  const minutes = Math.floor(millis / 60000);
  const remainder = millis % 60000;
  return `${String(minutes).padStart(2, "0")}:${String(Math.floor(remainder / 1000)).padStart(2, "0")}.${String(remainder % 1000).padStart(3, "0")}`;
}

function FindingCard({ finding, playbackReady, onListen, onUseFinding }) {
  const start = displayTimestamp(finding.startSeconds);
  const end = displayTimestamp(finding.endSeconds, true);
  const spectral = finding.kind === "persistent-narrowband-tone" || finding.kind === "fluctuating-upper-band-energy";
  return (
    <article className="min-w-0 space-y-3 rounded-2xl border border-zinc-800 bg-black p-4">
      <p className="text-sm font-medium tabular-nums text-zinc-300">
        {start} – {end}{spectral ? " (estimated passage)" : ""}
      </p>
      <h4 className="text-base font-semibold text-zinc-100">{finding.title}</h4>
      <p className="text-sm leading-6 text-zinc-300">{finding.rationale}</p>
      <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-3 text-sm leading-6">
        <p className="font-semibold text-zinc-100">Suggested repair</p>
        <p className="mt-1 text-zinc-300">{finding.nextAction}</p>
        <p className="mt-3 font-semibold text-zinc-100">Listen for</p>
        <p className="mt-1 text-zinc-300">{finding.listeningCheck}</p>
      </div>
      <button
        type="button"
        disabled={!playbackReady}
        onClick={() => onListen(finding)}
        aria-label={`Listen to passage at ${start}`}
        className="w-full rounded-xl bg-white px-4 py-3 text-sm font-semibold text-black hover:bg-zinc-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-200 disabled:cursor-not-allowed disabled:opacity-40 sm:w-auto"
      >
        Listen to passage
      </button>
      {onUseFinding ? (
        <button
          type="button"
          onClick={() => onUseFinding(finding)}
          aria-label={`Use timestamp and repair at ${start}`}
          className="w-full rounded-xl border border-zinc-700 px-4 py-3 text-sm font-semibold text-zinc-100 hover:bg-zinc-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-200 sm:w-auto"
        >
          Use timestamp and repair
        </button>
      ) : null}
    </article>
  );
}

function RecordingFindings({ label, scan, spectralScan, textureScan, audioUrl, onPlayback, onUseFinding }) {
  const audioRef = useRef(null);
  const [playbackReady, setPlaybackReady] = useState(false);
  const [playbackMessage, setPlaybackMessage] = useState("");

  useEffect(() => {
    const player = audioRef.current;
    return () => player?.pause();
  }, []);

  async function listen(finding) {
    const player = audioRef.current;
    if (!player || !playbackReady) return;
    setPlaybackMessage("");
    if (!Number.isFinite(player.duration) || finding.startSeconds >= player.duration) {
      setPlaybackMessage("This timestamp is not available in playback. Review the recording in your DAW.");
      return;
    }
    try {
      // Brief lead-in makes even a one-sample candidate possible to audition.
      player.currentTime = Math.max(0, finding.startSeconds - 0.5);
      await player.play();
    } catch {
      setPlaybackMessage("Playback could not start. Try the audio controls or listen in your DAW.");
    }
  }

  const waveformFindings = scan?.status === "ready" ? scan.findings : [];
  const spectralFindings = spectralScan?.status === "ready" ? spectralScan.findings : [];
  // Present one listening experiment first, not a cross-rule severity ranking.
  const textureFindings = textureScan?.status === "ready" ? textureScan.findings : [];
  const [first, ...remaining] = [...textureFindings, ...spectralFindings, ...waveformFindings];
  return (
    <section aria-label={label} className="min-w-0 space-y-3 rounded-2xl border border-zinc-800 bg-zinc-950 p-4">
      <div>
        <h3 className="font-semibold text-zinc-100">{label}</h3>
        {scan?.status === "ready" ? (
          <div className="mt-1">
            <p className="text-xs text-zinc-400">Waveform checks</p>
            {waveformFindings.length > 0 ? (
              <p className="text-sm text-zinc-400">{scan.totalFindings} measured {scan.totalFindings === 1 ? "passage" : "passages"} to review{scan.omittedFindings > 0 ? `; showing ${scan.findings.length} highest-priority passages by rule` : ""}.</p>
            ) : (
              <p className="text-sm leading-6 text-zinc-400">Neither configured check flagged a passage. Other audible issues may still be present.</p>
            )}
          </div>
        ) : (
          <p className="mt-1 text-sm leading-6 text-zinc-400">Localized screening is unavailable for this recording. Continue with the listening guide; no clean-audio conclusion can be drawn.</p>
        )}
        {textureScan?.status === "ready" ? (
          <div className="mt-2 text-sm leading-6 text-zinc-400">
            <p>{textureFindings.length > 0
              ? `${textureScan.totalFindings} ${textureScan.totalFindings === 1 ? "passage" : "passages"} with shifting brightness to check${textureScan.omittedFindings > 0 ? `; showing ${textureFindings.length}` : ""}.`
              : "No recurring upper-band energy changes flagged by this check. Other audible issues may still be present."}</p>
            {textureScan.unscannedTailFrames > 0 ? (
              <p className="text-xs">Texture screening used complete blocks through {displayTimestamp(textureScan.analyzedEndFrame / textureScan.sampleRate)}; the remaining tail was not screened.</p>
            ) : null}
          </div>
        ) : textureScan ? (
          <p className="mt-2 text-sm leading-6 text-zinc-400">Texture screening could not assess this recording{textureScan.status === "insufficient-duration" ? " (too short for this check)" : textureScan.status === "unsupported-resolution" ? " (unsupported frequency resolution)" : ""}. Continue listening.</p>
        ) : null}
        {spectralScan?.status === "ready" ? (
          <div className="mt-2 text-sm leading-6 text-zinc-400">
            <p>{spectralFindings.length > 0
              ? `${spectralScan.totalFindings} possible ringing ${spectralScan.totalFindings === 1 ? "passage" : "passages"} to listen to${spectralScan.omittedFindings > 0 ? `; showing ${spectralFindings.length}` : ""}.`
              : "No persistent narrowband tone flagged in analysed windows. Other audible issues may still be present."}</p>
            {spectralScan.unscannedTailFrames > 0 ? (
              <p className="text-xs">Spectral check used complete windows through {displayTimestamp(spectralScan.analyzedEndFrame / spectralScan.sampleRate)}; the short remaining tail was not screened by this rule.</p>
            ) : null}
          </div>
        ) : (
          <p className="mt-2 text-sm leading-6 text-zinc-400">{spectralScan?.status === "insufficient-duration"
            ? "Recording too short for the persistent-tone check."
            : "Spectral screening unavailable for this recording."} No conclusion about ringing can be drawn.</p>
        )}
      </div>
      {first ? (
        <>
          <audio
            ref={audioRef}
            src={audioUrl}
            controls
            preload="metadata"
            aria-label={`${label} passage playback`}
            className="block w-full max-w-full"
            onLoadedMetadata={(event) => {
              const duration = event.currentTarget.duration;
              setPlaybackReady(Number.isFinite(duration) && duration > 0);
            }}
            onPlay={(event) => onPlayback(event.currentTarget)}
            onError={() => {
              setPlaybackReady(false);
              setPlaybackMessage("Playback unavailable. Use the timestamps to listen in your DAW.");
            }}
          />
          {playbackMessage ? <p role="status" className="text-sm text-zinc-300">{playbackMessage}</p> : null}
          <p className="text-xs leading-5 text-zinc-400">Playback starts up to half a second before the marked passage. Pause or seek using the player. Times refer to the decoded recording.</p>
          <FindingCard finding={first} playbackReady={playbackReady} onListen={listen} onUseFinding={onUseFinding} />
          {remaining.length > 0 ? (
            <details className="rounded-xl border border-zinc-800 p-3">
              <summary className="cursor-pointer rounded text-sm font-semibold text-zinc-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-200">Other passages ({remaining.length})</summary>
              <div className="mt-3 space-y-3">
                {remaining.map((finding) => (
                  <FindingCard
                    key={`${finding.kind}-${finding.startFrame}`}
                    finding={finding}
                    playbackReady={playbackReady}
                    onListen={listen}
                    onUseFinding={onUseFinding}
                  />
                ))}
              </div>
            </details>
          ) : null}
        </>
      ) : null}
    </section>
  );
}

export default function ProducerLocalizedReview({ reviewMode, draftAnalysis, revisedAnalysis, originalUrl, revisedUrl, onUseFinding }) {
  const playing = useRef(null);
  const recordings = [
    { label: "Original draft", analysis: draftAnalysis, url: originalUrl },
    ...(reviewMode === "compare" ? [{ label: "Revised recording", analysis: revisedAnalysis, url: revisedUrl }] : []),
  ].map((recording) => {
    const eligible = recording.analysis?.status === "Ready" &&
      typeof recording.url === "string" && recording.url.startsWith("blob:");
    return {
      ...recording,
      scan: eligible ? getLocalizedAudioFindings(recording.analysis) : null,
      spectralScan: eligible ? getSpectralAudioFindings(recording.analysis) : null,
      textureScan: eligible ? getTextureAudioFindings(recording.analysis) : null,
    };
  }).filter((recording) => recording.scan || recording.spectralScan || recording.textureScan);

  if (!recordings.length) return null;
  const hasFindings = recordings.some(({ scan, spectralScan, textureScan }) =>
    [scan, spectralScan, textureScan].some((result) => result?.status === "ready" && result.findings.length > 0));
  return (
    <section aria-label="Localized audio review" className="mt-5 min-w-0 space-y-4 rounded-3xl border border-zinc-700 bg-zinc-950 p-4 sm:p-5">
      <div>
        <h3 className="text-lg font-semibold text-zinc-100">Where to listen first</h3>
        <p className="mt-1 text-sm leading-6 text-zinc-400">
          SoulFrame checks for near-full-scale peaks, brief internal digital silence, persistent narrow ringing tones and recurring shifts in upper-frequency energy. These are measured clues, not confirmed musical artifacts or proof of AI origin.
        </p>
      </div>
      {reviewMode === "compare" ? (
        <p className="text-sm leading-6 text-zinc-400">Each recording is screened independently. The passage counts do not establish musical improvement.</p>
      ) : null}
      {recordings.map(({ label, scan, spectralScan, textureScan, url, analysis }) => (
        <RecordingFindings
          key={`${label}-${url}`}
          label={label}
          scan={scan}
          spectralScan={spectralScan}
          textureScan={textureScan}
          audioUrl={url}
          onUseFinding={reviewMode === "draft" && label === "Original draft" && typeof onUseFinding === "function"
            ? (finding) => onUseFinding({ analysis, audioUrl: url, finding })
            : null}
          onPlayback={(player) => {
            if (playing.current && playing.current !== player) playing.current.pause();
            playing.current = player;
          }}
        />
      ))}
      {hasFindings ? (
        <button
          type="button"
          className="rounded-xl border border-zinc-700 px-4 py-3 text-sm font-semibold text-zinc-200 hover:bg-zinc-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-200"
          onClick={() => {
            const form = document.getElementById("guided-observation-form");
            form?.focus({ preventScroll: true });
            form?.scrollIntoView({ block: "start" });
          }}
        >
          Open observation form
        </button>
      ) : null}
    </section>
  );
}
