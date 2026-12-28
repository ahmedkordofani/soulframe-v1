# SoulFrame

**AI Music Humanization Review Tool**

SoulFrame helps music producers and artists listen more intentionally, review AI-generated music, and decide what to change to make a recording feel more human.

The aim is not to replace the producer's ear, but to support it: useful audio evidence, focused listening guidance, and clear human-led revision decisions.

**[Try SoulFrame](https://soulframe-v1.vercel.app)** · **[V7.14 release](https://github.com/ahmedkordofani/soulframe-v1/releases/tag/v7.14)**

## Start with your original draft

1. Choose an AI-generated recording. A revised version is not required.
2. SoulFrame reviews the audio in your browser and suggests what to listen for, including possible technical or texture concerns.
3. Listen to the suggested moments, record your own confirmed observations, and decide which revisions are worth making.
4. Use the revision checklist or action plan, optionally compare an edited recording, and prepare a producer report or client update.

## Current release — V7.14

**Contextual Workspace · 26 December 2026**

- Automatic draft review with listening-first guidance.
- Localized spectral and texture cues to support focused listening.
- Producer-confirmed observations and actionable revision priorities.
- Compact workspace navigation, with session and delivery tools available when needed.
- Optional before-and-after comparison, sample projects, artifact reference material, and report exports.

The public release is **browser-only**. It does not require an account or a configured cloud backend.

### Release verification

| Check | Result |
| --- | ---: |
| Regression tests | 1,222 passed |
| Cumulative local browser checks | 208 passed |
| Public production smoke checks | 7 passed |
| Lint and production build | Passed |

Release commit: `55ad9b5`. See the [release notes](https://github.com/ahmedkordofani/soulframe-v1/releases/tag/v7.14).

These checks establish software behaviour in controlled test scenarios, not proof of musical quality or perceptual detection accuracy.

## Privacy and limitations

- Audio analysis takes place in your browser. The public deployment does not upload audio or automatically synchronize project metadata.
- Browser project saves and JSON backups are explicit. Clearing site data can remove local projects; keep a separate backup if needed.
- Audio measurements and possible artifact cues are **listening aids**, not confirmed diagnoses. SoulFrame does not reliably identify whether a song was AI-generated, guarantee specific artifact detection, measure emotional authenticity, or automatically humanize a recording.
- Optional local API and authenticated Supabase metadata workflows remain development features. They are not enabled in the public release. Do not expose the local development API publicly, use service-role keys in the frontend, or apply database migrations without a reviewed rollout.

The final musical and creative decisions remain with the producer.

## Development

Node.js 22 (matching GitHub Actions) and npm are used for this React/Vite project.

```bash
npm ci
npm run dev
```

```bash
npm test
npm run lint
npm run build
```

`npm run verify` runs the regression tests and production build together. GitHub Actions runs this verification on the configured branches and pull requests.

The code is organized into audio analysis, listening and review, project/session state, reporting, and optional backend modules.

### Further documentation

- [Professional producer workflow](docs/v76-professional-producer-workflow.md)
- [Advanced audio validation](docs/v75-advanced-audio-validation.md)
- [Quality checklist](docs/quality-checklist.md)
- [Development backend deployment boundaries](docs/v6-deployment-readiness.md)
- [Cloud mutation safety](docs/v6-cloud-mutation-safety.md) and [recovery policy](docs/v6-cloud-recovery-policy.md)
- [Technical documentation](docs/) · [Release history](https://github.com/ahmedkordofani/soulframe-v1/releases)

Earlier architecture, backend development and release notes remain available in the [historical README at the V7.14 tag](https://github.com/ahmedkordofani/soulframe-v1/blob/v7.14/README.md) and repository history. They describe earlier milestones rather than the current public experience.

---

Built by [ChordOfAnnie](https://chordofannie.com).

**Less is more. Keep the human ear at the centre of the creative process.**
