# Phase 1 validation

Use consenting volunteers in safely staged demonstrations. Use posture-only poses and stop if a participant is uncomfortable. Never record or test with an actual seizure. A posture estimate carries no evidence of safe first-aid technique.

## Test types

- `npm test` exercises deterministic synthetic landmarks, timestamp gaps, confidence, matching, coordinate normalization, and backend selection.
- `npm run test:e2e` uses a real browser and a synthetic landmark worker. The color-block WebM in `tests/fixtures` is a generated clip with no people. The tests exercise decoding, playback, seeking, role selection, cancellation, URL revocation, camera lifecycle, error states, and fallback requests.
- `npm run test:inference` runs the real model against a local clip you supply. It expects at least two detections in a frame for each model and reports a short diagnostic snapshot. A short pass confirms integration and detection on that clip. Accuracy, posture validity, and stable identities need the staged protocol below.

Use a 10–20 second MP4 or WebM with two well-lit, well-separated, full-body subjects, both visible near the start. Prepare the models and build before running the probe.

```powershell
npm run models
npm run build
npx playwright install chromium
$env:SEIZURE_DRILL_CLIP = 'C:\path\to\staged-two-person.webm'
npm run test:inference
```

The probe defaults to CPU and runs each model sequentially. Set `$env:SEIZURE_DRILL_COMPUTE = 'gpu'` for the GPU-preferred run. Record the effective delegate and execution context from the diagnostics. The clip stays on the test machine.

## Staged protocol

Start with Lite, a steady camera, even lighting, a level frame, and two well-separated adults fully visible. Record the source, resolution, frame rate if known, model, effective backend, browser version, OS, and hardware. For repeatable comparisons, use local playback of the same staged clip.

| Trial                  | What to observe                                                                                                                                                                                                                                                                                |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Two participants       | Assign a different role to each track. Ask both to walk independently and change left/right order without overlapping. Log track IDs during the sequence, ID switches, and missed detections.                                                                                                  |
| Occlusion and crossing | Briefly block part of one participant, cross the participants' paths, then repeat with one person out of view for over a second. Note when detections are missing, a track is held, an association is ambiguous, or a new ID appears.                                                          |
| Floor-level poses      | Use staged static standing, face-up, and side-lying poses with a clear view of the body. Hold each pose for several seconds. Record emitted labels, uncertainty, and time to the first stable label. Include a simple seated control.                                                          |
| Transitions            | Stage slow and quicker transitions with breaks. Note uncertainty during motion and any stale label after an occlusion or completed posture change.                                                                                                                                             |
| Camera placement       | Repeat with a low, mid-height, and oblique camera. Try a portrait crop, backlighting, and one person partially out of frame. Check overlay alignment and changes in visibility and uncertainty.                                                                                                |
| Lifecycle              | Pause and seek backward, replay, change models, switch inputs, and stop while loading. Verify old results clear on discontinuities and the camera indicator turns off when the webcam source is stopped or replaced.                                                                           |
| Performance            | On the same clip, warm up each model/backend for at least five seconds. Record the diagnostics at three spaced intervals for each of three runs. Compare rate, mean inference, pipeline p95, skipped/processed counts, and whether controls remain responsive. Record CPU fallback separately. |

## Record each run

| Hardware / browser | Source / resolution | Model / delegate / thread | FPS / mean inference / p95 | Processed / skipped | Detection misses / ID switches | Posture errors / uncertainty |
| ------------------ | ------------------- | ------------------------- | -------------------------- | ------------------- | ------------------------------ | ---------------------------- |
|                    |                     |                           |                            |                     |                                |                              |

Inference rate, mean inference, and pipeline p95 are rolling summaries of up to two seconds and 120 completed frames. Inference time measures the MediaPipe call. Pipeline time includes capture, transfer, inference, and tracking through receipt of a result, before browser painting. Counts apply to the current analysis segment. Skips count busy or rate-limited samples and gaps in presented-frame counters when the browser exposes them. Camera sensor and decoder drops can be invisible. Compare counts only across equivalent clip ranges and configurations.
