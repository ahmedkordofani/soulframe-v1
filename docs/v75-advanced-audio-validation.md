# SoulFrame V7.5 - Advanced Audio Validation

Date: 2026-12-11

Development branch: feature/v75-advanced-audio-validation

Baseline: V7.4 Intelligence Consolidation
Baseline commit: 578277129bc6056cd348e38443f07e53152165f0

## 1. Milestone objective

Strengthen the numerical reliability, interpretation boundaries,
recording integrity protection and reporting consistency of
SoulFrame's browser-based audio analysis.

SoulFrame remains a human-led music review tool. Automated
measurements and screening heuristics support producer decisions
but do not establish musical authenticity or improvement.

## 2. Controlled audio validation

Added deterministic audio fixtures and regression coverage for:

- Known-amplitude signals and digital silence.
- Core sample peak and RMS measurements.
- Stereo balance and zero-lag correlation.
- Spectral and texture proxy behaviour.
- Invalid, empty, unequal-length and non-finite channel inputs.
- Very low-level audio and silent stereo channels.
- Recording integrity restrictions and normal audio recovery.

Controlled fixtures are defined in:

tests/fixtures/v75AudioFixtures.mjs

The tests distinguish exact digital silence from non-zero,
very low-level signals.

## 3. Measurement and interpretation boundaries

Source WAV format evidence remains separate from browser-decoded
audio measurements.

The V7.4 standardized 44100 Hz analysis decoding approach
is preserved.

Decoded sample peak is not true peak and does not independently
establish source-file clipping.

Stereo correlation is a full-recording zero-lag waveform
relationship, not a definitive mono-compatibility assessment.

Stereo balance measures relative channel RMS energy rather
than creative intent or musical quality.

Brightness and texture indicators remain experimental
signal-based proxies. They do not establish AI origin,
musical instability or confirmed audible artifacts.

Dynamics indicators do not independently establish compression,
musical expressiveness or production quality.

Technical readiness and humanization priority scores remain
screening heuristics rather than objective musical assessments.

## 4. Shared recording integrity policy

The shared evidence context identifies:

- Silent original recordings.
- Silent revised recordings in comparison mode.
- Both required recordings being silent.
- Valid draft reviews with an inactive revised recording.

When a required recording is silent:

- Individual recording measurements remain available.
- Silent recordings do not receive musical screening scores.
- Project-level comparison conclusions are withheld.
- Project-level musical revision recommendations are withheld.
- Delivery preparation is withheld.
- Integrity-specific guidance replaces ordinary action plans.
- Producer listening and approval remain required.

Valid recordings restore ordinary review functionality without
requiring a session reset.

Recording integrity protection does not modify historical
producer-confirmed observations or automatically approve,
verify or complete producer revision tasks.

## 5. Reporting and delivery consistency

The recording integrity policy is applied across:

- Analyze workspace and quality preview.
- Evidence report presentation and exports.
- Before/after comparison panels.
- Artifact clues and producer listening focus.
- Section review notes.
- Humanization action plans and client-safe exports.
- Producer Intelligence.
- Session summary.
- Revision and delivery checklists.
- Client update generation.
- Report output pack.
- Final handoff and export manifest.
- Client Delivery Experience and delivery note exports.

Client delivery readiness is placed on hold when a required
recording is silent.

Available integrity documentation is not treated as evidence
of successful musical assessment or delivery approval.

Private producer evidence remains separate from client-safe
outputs.

## 6. Independent PCM WAV validation

Independent implementation: Python standard library wave,
integer PCM accumulation and full-recording calculations.

Reference recording:
Wartime Relics New Song 2026 Final.wav

| Measurement | SoulFrame | Independent reference |
|---|---:|---:|
| PCM sample peak | -0.10 dBFS | -0.100243 dBFS |
| Combined RMS | -9.4 dBFS | -9.359347 dBFS |
| Stereo balance R/L | +0.20 dB | +0.197671 dB |
| Stereo correlation | 0.78 | 0.779327 |
| Duration | 3:57 | 237.495601 sec |
| Sample rate | 44100 Hz | 44100 Hz |
| Bit depth | 16-bit | 16-bit |
| Channels | 2 | 2 |

Independent WAV reference checks: 6/6 passed.

Comparison tolerances:

- Sample peak: 0.01 dB.
- Combined RMS: 0.10 dB.
- Stereo balance: 0.01 dB.
- Stereo correlation: 0.01.

These tolerances compare independent calculations with rounded
SoulFrame display values. They are not delivery standards.

## 7. Independent digital silence validation

Reference recording: Digital Silence.wav

- Sample rate: 44100 Hz.
- Format: stereo PCM16 WAV.
- Frames: 88200.
- Duration: exactly 2 seconds.
- Maximum absolute integer sample: zero.
- Sample peak: negative infinity dBFS.
- Combined RMS: negative infinity dBFS.
- Stereo balance: undefined.
- Stereo correlation: undefined.

Independent digital silence checks: 7/7 passed.

## 8. Independent MP3 validation

Independent decoder: FFmpeg 8.0.

Reference recording: Wartime Relics.mp3

Decoded output configured as 44100 Hz stereo floating-point PCM.
Independent measurements calculated using Python.

| Measurement | SoulFrame | Independent reference |
|---|---:|---:|
| Decoded sample peak | -1.9 dBFS | -1.934964 dBFS |
| Combined RMS | -17.8 dBFS | -17.760944 dBFS |
| Stereo balance R/L | +1.15 dB | +1.152001 dB |
| Stereo correlation | 0.87 | 0.869934200 |
| Duration | 3:57 | 237.600000 sec |

Independent MP3 checks: 6/6 passed.

Comparison tolerances:

- Sample peak: 0.20 dB.
- Combined RMS: 0.10 dB.
- Stereo balance: 0.03 dB.
- Stereo correlation: 0.02.

The configured output sample rate and channel count do not
independently establish the original MP3 encoding properties.

Total independent numerical checks: 19/19 passed.

## 9. Browser regression validation

Verified scenarios:

1. Silent draft analysis.
2. Silent draft report presentation.
3. Client delivery presentation under recording integrity hold.
4. Delivery note clipboard export under integrity hold.
5. Supporting outputs under integrity hold.
6. Silent original with valid revision.
7. Valid original with silent revision.
8. Both required recordings silent.
9. Normal audio recovery without a session reset.

All nine scenarios passed the defined checks following
the targeted presentation corrections.

Additional delivery recovery verification passed.

The recovered Wartime Relics comparison retained:

| Screening indicator | Original | Revised |
|---|---:|---:|
| Technical readiness | 95/100 | 78/100 |
| Humanization priority | 39/100 | 57/100 |
| Estimated clipping risk | Low | Medium |

The recovered client delivery preparation score was 85/100.
This score does not establish musical quality or delivery approval.

## 10. Automated regression and quality checks

V7.4 baseline: 924 automated tests.

V7.5 total: 1069 automated tests passed.

Additional tests: 145.

New regression test files: 16.
New controlled fixture modules: 1.

Final validation:

- Full automated regression suite: passed.
- Production build: passed.
- ESLint: passed.
- Git whitespace check: passed.
- Development inventory preservation: passed.

## 11. Known limitations and deferred work

Independent numerical agreement is established for the tested
recordings and measurement properties, not all audio formats,
decoders, devices or browser environments.

True-peak measurement, perceptual loudness, verified artifact
detection, musical authenticity and perceptual humanization
effectiveness are outside the validated claims of V7.5.

The existing signal-based heuristics require further
perceptual research and producer listening validation.

Some legacy navigation labels, report headings, generic
checklist descriptions and unscoped technical guidance remain
deferred presentation improvements.

The dual-silence action heading remains singular, although
its detailed guidance correctly identifies both recordings.

No automatic musical improvement or client delivery approval
is introduced.

## 12. Privacy and development boundaries

Audio inspection remains browser-based.

The independent validation recordings were processed locally
and were not uploaded to external services.

Reference recordings, historical archives and temporary
development backups are excluded from the milestone commit.

No live database changes, remote pushes or deployments were
performed during the documented development and validation.

Local Git integration and verified milestone backup are
separate closure steps.
