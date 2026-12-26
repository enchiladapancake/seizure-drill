# Seizure Drill · Vision Lab

Phase 1 is a browser-based computer vision lab for validating multi-person pose estimation, identity association, and experimental posture recognition. Seizure Drill supports educational rehearsal only. Use safely staged demonstrations. Posture estimates cannot establish first-aid technique.

## Run locally

Install Node.js 24 LTS and npm, then run these commands from the repository root.

```sh
npm ci
npm run models
npm run dev
```

Open [http://127.0.0.1:5173/](http://127.0.0.1:5173/). Choose **Enable webcam** and allow camera access, or choose **Open video** to load a local MP4 or WebM. Start with Lite and separate two volunteers in the frame. Assign roles in **Participants** and use **Run diagnostics** to compare models and backends. Select **Stop input** to release the source.

`npm run models` downloads and verifies the pinned official MediaPipe weights in the ignored `public/models/` directory. The runtime reads locally served model and WASM assets. Camera audio is disabled. Footage and diagnostics are kept in browser memory with no server processing or telemetry. The dev and preview servers supply a connection policy for the page and worker. Preserve a same-origin connection policy for the worker script if serving `dist/` elsewhere.

Use current desktop Chrome or Edge with WebAssembly SIMD, WebGL2, workers, and an available camera or supported video codec. Camera permissions require loopback or HTTPS. Worker GPU support depends on browser and drivers. The default tries worker GPU, followed by worker CPU and rate-limited main-thread CPU. Selecting CPU starts with worker CPU. The MediaPipe runtime can still require a graphics context for frame input with a CPU delegate. Other browsers and mobile hardware need validation.

## Development

| Command                           | Purpose                                                      |
| --------------------------------- | ------------------------------------------------------------ |
| `npm run check`                   | Strict type checking, ESLint, Prettier check, and Vitest     |
| `npm run format`                  | Format project files                                         |
| `npm run build`                   | Type-check and build static assets into `dist/`              |
| `npm run preview`                 | Serve the production build locally                           |
| `npx playwright install chromium` | Install the Playwright test browser                          |
| `npm run test:e2e`                | Run deterministic browser tests against the production build |
| `npm run test:inference`          | Exercise actual MediaPipe on a supplied local clip           |

Build before running Playwright. GitHub Actions runs the deterministic checks and browser suite without external video fixtures or model weights. See the [validation protocol](docs/validation.md) for the real inference command, staged trials, and benchmarking worksheet.

## Architecture and work areas

| Work area             | Responsibility                                                                                                                                                                                                  |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Computer vision       | `src/vision/` wraps MediaPipe in a replaceable provider with a one-frame worker protocol and backend fallback. `src/recognition/` owns coordinate features, track association, and time-based posture evidence. |
| Scenario evaluation   | `src/contracts.ts` defines versioned `ProtocolDefinition`, `ScenarioDefinition`, `DrillSession`, timestamped `ActionEvidence`, and `AssessmentResult`. Evaluation and clinical content are future work.         |
| Application interface | `src/ui/` renders capture, overlays, role assignment, and metrics. `src/media/` owns playback, camera lifecycle, cancellation, frame scheduling, and diagnostics.                                               |

The provider returns an unordered `PoseFrame` of image-normalized landmarks. The tracker associates detections by torso geometry and short-term motion, then emits `ParticipantTrack` records carrying ephemeral IDs, manually assigned roles, visibility, and posture evidence. It withholds association when competing matches are close and retains missed tracks for up to 1.1 seconds of source time. Posture candidates need at least 400 ms across three observations, with gaps of at most 350 ms. Seeking, replay, source replacement, model changes, and fallback restarts clear the current tracks and roles.

## Limits and next work

- The stock BlazePose task requests up to four poses. Close or overlapping people can collapse into one detection. Identity can swap during difficult crossings and cannot be recovered reliably after long occlusion. [MediaPipe multi-pose discussion](https://github.com/google-ai-edge/mediapipe/issues/4681)
- Posture estimates depend on visible anatomy, camera orientation, scale, and noisy relative depth. When cues are insufficient, the lab reports uncertainty. A slow backend can also produce gaps that prevent a stable label. [BlazePose model card](https://storage.googleapis.com/mediapipe-assets/Model%20Card%20BlazePose%20GHUM%203D.pdf)
- First collect and label staged two-person clips under the validation protocol. Use them to quantify misses, identity switches, and uncertainty. Compare a detector trained for multiple people if overlap remains a blocker. Build scenario evaluation in a separate module once the available evidence is characterized.
