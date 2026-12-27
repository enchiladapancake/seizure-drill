# Rehearsal status

This page describes scenario `convulsive-seizure-at-home` 2.0.0, protocol `seizure-first-aid` 1.1.0, and assessment rules 2.0.0.

## What works

- One scenario with three storylines: a long seizure, a short seizure, and a first seizure. Choices can be made in any order within a stage.
- An action plan with a 911 call time and a contact, typed in and confirmed by the user. Nothing is prefilled. The call time sets how long the seizure lasts and when the call is due. The contact appears in the story and in the results. Times later than five minutes are not offered. The plan stays in the tab with the rest of the session.
- A real running timer. The user starts it, watches it, and stops it. The story runs on the same clock, never announces the call time, and stops the shaking by itself. A skip control moves the story and the timer together, and stops 10 seconds short of the call time and of the end.
- A camera-driven step. After **Turn Alex gently onto their side** is chosen, the app shows what the camera reads and moves the story on once it sees the back-to-side change for one second. **Continue without the camera** is always available.
- Setup with safety agreements, opt-in recording, a camera check, and role assignment. Roles must be confirmed again after disputed tracking.
- Choices are logged with the session time and the story time, which includes anything skipped. The app cannot place a call.
- Each result carries its rationale, evidence, timestamps, coverage and source quotes. Selecting a moment moves the replay to it.
- Recordings have no audio and stay in browser memory. You can delete the video or the whole rehearsal. Closing or reloading the tab discards both. A session ends after 15 minutes.
- If the camera drops or the rehearsal stops early, the partial session is still reviewable, and unfinished parts are marked as unable to verify.

## How results are decided

| Label in the app            | Basis                                              | Possible outcomes                   |
| --------------------------- | -------------------------------------------------- | ----------------------------------- |
| Recorded choice             | A choice entered on screen. Shows a decision only. | Confirmed, missed, unable to verify |
| Experimental camera reading | Pose geometry linked to a confirmed role           | Confirmed, missed, unable to verify |
| Not verified                | No supported recognizer                            | Always unable to verify             |

The timer is confirmed when it was started before the shaking stopped, and the result compares its reading with how long the shaking lasted. The plan call is confirmed at any point before the shaking stops, with the call time shown beside the plan. It applies only when the shaking outlasts the plan, and never to the first-seizure storyline, where the cited guidance is to call regardless.

A choice is missed only after every stage offering it has finished. A camera observation is missed only when all of these hold: the stages finished, they lasted at least 5 seconds, at least 80% of that time was readable, no gap was longer than 2 seconds, and one tracked person held the role in one tracking segment. **Alex seen moving from back to side** needs the camera to read lying on the back, then lying on the side within 10 seconds, held for one second. Anything else is unable to verify. It is never missed, and lying on the side alone does not count. These thresholds are starting values, not measured ones.

## What is experimental

- Presence, responder distance, side-lying, and the back-to-side change. Distance is measured in the image in torso lengths and ignores depth.
- Posture rules can fail for unusual camera angles, partial views, or loose clothing. Close or overlapping people can merge into one detection, which is likely while a responder is beside someone on the floor. Expect many "unable to verify" results. See the [close-proximity notes](close-proximity.md).

- Slow graphics hardware limits posture. Its rules need a usable frame at least every 350 ms, so side-lying cannot be read below about 3 frames per second. **Run diagnostics** in Vision Lab shows the rate on your machine. The rehearsal always uses the Lite model with GPU preferred.

## What needs physical validation

No staged recording of real people has been run through the rehearsal flow. Before relying on camera observations:

1. Follow the [validation protocol](validation.md) with consenting adults, including floor postures with a second person nearby.
2. Measure false back-to-side confirmations, which would also move the story too early, and how often a real roll goes unseen, then set the thresholds from held-out clips.
3. Check role continuity when the responder approaches and when Alex settles onto the mat.
4. Try the full flow on the cameras, browsers and phones you plan to support. Automated tests cover desktop Chromium only.
5. Compare replay timing on a real camera. With a synthetic time-coded camera, replayed frames were about 0.1 seconds earlier than the logged choice.

## Sources and review

| Source                                                                                                   | How it was checked on 2026-12-26                                                                                                                                                                                                                                                                                                                            |
| -------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [CDC, First Aid for Seizures](https://www.cdc.gov/epilepsy/first-aid-for-seizures/index.html)            | Read in full                                                                                                                                                                                                                                                                                                                                                |
| [2024 AHA and American Red Cross Guidelines for First Aid](https://doi.org/10.1161/CIR.0000000000001281) | Seizure recommendations read in a [hosted PDF copy](https://sae-emergencias.org.ar/wp-content/uploads/2025/04/2024-American-Heart-Association-and-American-Red-Cross-Guidelines-for-First-Aid.pdf) and compared with an [AHA training memo](https://www.heart.org/-/media/23A881B56D8948F9B10728666FD04E2C.ashx). The journal site blocked automated access |
| [Epilepsy Foundation of Minnesota](https://epilepsyfoundationmn.org/seizure-first-aid/)                  | Read in full                                                                                                                                                                                                                                                                                                                                                |
| [Epilepsy Foundation of Northern California](https://www.epilepsynorcal.org/seizure-first-aid/)          | Read in full                                                                                                                                                                                                                                                                                                                                                |
| [Epilepsy Foundation, national page](https://www.epilepsy.com/recognition/first-aid-resources)           | Search excerpts only. The site blocked automated access. No criterion quotes it, and a person still needs to compare it                                                                                                                                                                                                                                     |

No clinician has reviewed the scenario, the criteria, or the wording. How long each storyline shakes is scripted for teaching and does not come from a source. The scenario covers one adult convulsive seizure. It leaves out several published reasons to call emergency services, including pregnancy, injury, breathing difficulty, repeated seizures, water, diabetes, and infants.

## Tests

`npm run check` covers scenario paths, evidence intervals, assessment uncertainty, identity changes, the action plan, the story clock, and replay mapping with labeled synthetic data. `npm run test:e2e` completes rehearsals in Chromium with synthetic poses and a real `MediaRecorder`, including the camera-driven step, replay timing, camera loss, and a phone layout. Neither measures recognition accuracy.
