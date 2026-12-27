# Seizure Drill

Seizure Drill is a local app for rehearsing seizure first-aid decisions. Two people stage a safe scenario in front of a camera, make each decision as the story unfolds, then review a timestamped assessment beside an optional video replay. Vision Lab, the diagnostic workspace for the pose pipeline, stays available at `#/lab`.

The app is for educational rehearsal only. It does not certify skill, score competence, or verify physical technique. Its first-aid content cites published guidance and has had no clinical review. [Rehearsal status](docs/rehearsal.md) lists what works, what is experimental, and what still needs physical validation.

## Run locally

Install Node.js 24 LTS and npm, then run these commands from the repository root.

```sh
npm ci
npm run models
npm run dev
```

Open [http://127.0.0.1:5173/](http://127.0.0.1:5173/) and choose **Set up this rehearsal**. Pick a storyline, enter the call time and contact from an action plan, agree on the safety points, decide whether to record, then turn on the camera and say who is who. A third person at the screen makes it easier to enter the choices the responder calls out.

### Vision Lab

Open [Vision Lab](http://127.0.0.1:5173/#/lab). Choose **Enable webcam** and allow camera access, or choose **Open video** to load a local MP4 or WebM. Start with Lite and separate two volunteers in the frame. Assign roles in **Participants** and use **Run diagnostics** to compare models and backends. Select **Stop input** to release the source.

Choose **Evaluation mode** to label a local recording, run the selected model through it, and export summary metrics. Keep video and private annotation JSON in the [ignored directory](private-evaluation/). The [validation protocol](docs/validation.md) gives the recording plan, scoring definitions, and model comparison steps.

`npm run models` downloads and verifies the pinned official MediaPipe weights in the ignored `public/models/` directory. The runtime reads locally served model and WASM assets. Camera audio is disabled. Footage, session recordings and diagnostics are kept in browser memory with no server processing or telemetry. The dev and preview servers supply a connection policy for the page and worker. Preserve a same-origin connection policy for the worker script if serving `dist/` elsewhere.

Use current desktop Chrome or Edge with WebAssembly SIMD, WebGL2, workers, and an available camera or supported video codec. Camera permissions require loopback or HTTPS. Worker GPU support depends on browser and drivers. The default tries worker GPU, followed by worker CPU and rate-limited main-thread CPU. Selecting CPU starts with worker CPU. The MediaPipe runtime can still require a graphics context for frame input with a CPU delegate. Other browsers and mobile hardware need validation.

## Development

| Command                           | Purpose                                                                                |
| --------------------------------- | -------------------------------------------------------------------------------------- |
| `npm run check`                   | Strict type checking, ESLint, Prettier check, and Vitest                               |
| `npm run format`                  | Format project files                                                                   |
| `npm run build`                   | Type-check and build static assets into `dist/`                                        |
| `npm run preview`                 | Serve the production build locally                                                     |
| `npx playwright install chromium` | Install the Playwright test browser                                                    |
| `npm run test:e2e`                | Run deterministic browser tests against the production build                           |
| `npm run test:inference`          | Run actual MediaPipe on a synthetic empty clip and optionally on a supplied local clip |

Build before running Playwright. GitHub Actions runs the deterministic checks and browser suite without external video fixtures or model weights. See the [validation protocol](docs/validation.md) for the real inference command, staged trials, and benchmarking worksheet.

## Architecture and work areas

| Work area             | Responsibility                                                                                                                                                                                                                                                                                              |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Computer vision       | `src/vision/` wraps MediaPipe in a replaceable provider with a one-frame worker protocol and backend fallback. `src/recognition/` owns coordinate features, track association, and time-based posture evidence. `actions.ts` defines the recognizer interface and the experimental observable-action rules. |
| Scenario and protocol | `src/scenario/` holds the versioned protocol with its source quotes, the scenario script, and a pure engine for stages, storylines and choices. `src/contracts.ts` defines the shared types.                                                                                                                |
| Session               | `src/session/` runs one rehearsal on top of the camera pipeline. It folds recognizer readings into evidence intervals, records video on request, and maps the replay to the session clock.                                                                                                                  |
| Assessment            | `src/assessment/` turns a finished session into confirmed, missed, or unable-to-verify results with a rationale, coverage and provenance.                                                                                                                                                                   |
| Empirical evaluation  | `src/evaluation/` validates independent ground truth and scores real-time playback against timestamped checkpoints. The evaluator retains the nearest usable sample per checkpoint and exports aggregate metrics.                                                                                           |
| Application interface | `src/ui/` renders the rehearsal screens and Vision Lab. `src/media/` owns playback, camera lifecycle, cancellation, frame scheduling, and diagnostics.                                                                                                                                                      |

The provider returns an unordered `PoseFrame` of image-normalized landmarks. The tracker uses full or shared partial torso geometry and short-term motion. A partial detection can maintain a provisional track without exposing role or posture evidence. Missed tracks can persist for up to 1.1 seconds of source time. Uncontested full geometry can restore a role after a short isolated dropout. A disputed association, crowded encounter, or weak or prolonged recovery requires explicit role reconfirmation. Track IDs represent geometric continuity, and physical identity still needs human validation.

By default, posture candidates need at least 400 ms across three usable observations, with gaps of at most 350 ms. Evidence expires after 500 ms without a fresh result. Adjust these thresholds in **Inference settings** and record them with each evaluation. Seeking, replay, source replacement, model changes, and fallback restarts clear the current tracks and roles.

## Limits and next work

- The stock BlazePose task requests up to four poses. Close or overlapping people can collapse into one detection, and difficult crossings can still produce geometrically plausible ID swaps. **Sensitive** is an experimental profile for comparing overlap recall with the existing baseline. [Close-proximity investigation](docs/close-proximity.md)
- Posture estimates depend on visible anatomy, camera orientation, scale, and noisy relative depth. When cues are insufficient, the lab reports uncertainty. A slow backend can also produce gaps that prevent a stable label. [BlazePose model card](https://storage.googleapis.com/mediapipe-assets/Model%20Card%20BlazePose%20GHUM%203D.pdf)
- Use annotated, safely staged clips to measure posture coverage and false confirmations before relying on machine observations for scenario assessment. See the [validation protocol](docs/validation.md).
