# Vision Lab validation

This protocol measures the vision pipeline. For what the rehearsal app still needs, see [rehearsal status](rehearsal.md).

Use consenting adults in safely staged posture demonstrations. Never record an actual seizure or add simulated convulsions, forced movement, or medical technique. Agree on who can view the clips and when to delete them. Keep recordings and timestamped labels in `private-evaluation/`, which ignores its contents in Git.

## Collect the recordings

Use a stationary landscape camera at 720p or 1080p and 30 FPS. Keep the full bodies in view and use even lighting. Record separate silent or muted MP4 or WebM clips, about 20–40 seconds each. Assign the volunteers the labels **A** and **B** and retain those labels when they change sides. Repeat each clip twice. Record the approximate camera height and distance separately so you can reproduce the framing.

| Clip                       | Staging                                                                                                                                                                                                                                                                                   |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Separated control          | Begin with both people standing and well separated for five seconds. Have them move independently while staying apart. End with both standing and in frame.                                                                                                                               |
| Close and crossing         | Begin separated. Have the volunteers stand shoulder to shoulder, separate, then walk past one another slowly with clear physical space. Let each be partly obscured from the camera at least once.                                                                                        |
| Leave and return           | Begin with both visible. Have A step behind a stationary obstruction for a brief interval, then leave the frame for at least two seconds and return from the same side. B stays visible. Repeat with B.                                                                                   |
| Floor posture and controls | In separate takes, have one volunteer settle comfortably into standing, face-up, or side-lying positions while the other stays standing. Hold each position for about five seconds. Include seated, crouched, and transition intervals as **Other posture** when clearly distinguishable. |
| Framing changes            | Repeat one floor and one crossing clip with a lower or oblique camera. Add a controlled crop where a shoulder or hip goes out of view.                                                                                                                                                    |

Align the camera horizontally. Keep some frames with nobody visible for a false-confirmation control. Record harder lighting or angles as separate clips. Use held-out volunteers or camera setups for the final comparison if you tune thresholds.

## Annotate and run

```powershell
npm ci
npm run models
npm run dev
```

1. Open [Vision Lab](http://127.0.0.1:5173/#/lab), select **Evaluation mode**, and **Open video**. Annotation playback hides model predictions.
2. Scrub to a known checkpoint and select **New checkpoint**. Click the center of each visible torso in the video preview or enter percentages measured from the top-left of the image. Choose the subject letter and posture, then select **Set participant**. Repeat for everyone visible. Select **Save checkpoint**. If nobody is visible, select **Save as no visible people**. Use **Unknown posture** when the person is visible but the posture cannot be judged.
3. Place checkpoints every second during a hold and every 0.35–0.5 seconds near a crossing, reappearance, or transition. Keep one checkpoint before and one after every challenge. A fully hidden or off-screen participant is omitted from the visible set. Each checkpoint represents the complete visible set, and the shortest accepted spacing is 301 ms.
4. Select **Save private labels** and save the JSON beside the clip in `private-evaluation/`. Use **Import labels** when reopening the same file. Vision Lab verifies byte size, dimensions and duration. Keep the original clip and labels paired, since these checks cannot distinguish two recordings with identical metadata.
5. Pick **Lite**, **CPU**, and **Balanced · baseline**, then select **Run benchmark**. Leave the tab in front until the end. Repeat with **Full**, **Heavy**, and the **Sensitive** detection profile using the same saved labels. Compare runs on the same browser, machine, compute backend and clip. Run each configuration at least three times to see the spread. Evaluate GPU separately and record the effective backend.
6. Export the completed runs as JSON or CSV before opening a different clip. The export contains aggregate metrics and settings. It excludes names, filenames, video, landmark coordinates, labels, and track IDs. Use the private labels export to retain editable checkpoints.

## Interpret results

- A run keeps the normal real-time frame budget and scans the entire recording. Slow inference can skip frames. The evaluator keeps the nearest completed sample within ±150 ms of each checkpoint. Checkpoints without a usable sample count against alignment and posture coverage. They are excluded from the raw detection-miss denominator.
- A one-to-one spatial match uses torso centers and a 0.14 image-height radius. **Misses** are unmatched visible subjects among aligned checkpoints. Extra localized and unlocalized detections are separate counts. Close alternative assignments are ambiguous and cannot earn identity or posture credit. Use careful, consistent center labels in crowded frames.
- **ID switches** compare matched tracker IDs for the same subject at adjacent checkpoints. ID changes across an unscored gap appear separately as **reacquisition ID changes**. Both counts estimate events at checkpoints and can miss switches between them. Identity coverage is the fraction of visible subject observations with a spatially matched track carrying continuous association.
- **Posture coverage** is the proportion of posture-rated visible subjects that receive a stable label. **Precision** is correct estimates divided by estimates of that class. **Recall** is correct estimates divided by ground-truth observations of that class, including missing frames and abstentions in the denominator. Undefined ratios export as null.
- **False confirmations** include wrong stable labels and stable labels on unmatched localized detections at fully labeled checkpoints. Ambiguous matches and unknown posture labels are tallied as unscored confirmations. These are vision error metrics.
- **Timestamp error** measures the absolute difference between the annotation time and its aligned source-frame time. The measure reflects sampling and alignment, while posture transition delay requires a separate frame-by-frame review.
- Full-pass FPS is completed frames divided by playback wall time after model initialization. Mean and p95 inference latency measure the MediaPipe call. Pipeline latency also includes capture, transfer, and tracking. P95 is rounded up to 1 ms and capped at the 12-second worker timeout. Skips are observable gaps or budget drops. Dropped frames at the decoder or camera can be invisible.

## Automated checks

```powershell
npm run check
npm run build
npx playwright install chromium
npm run test:e2e
npm run test:inference
```

Vitest exercises deterministic landmarks and metric math. Browser lifecycle and editor tests inject synthetic model output. The real-model suite runs complete four-second passes on the existing empty color-block fixture. This tests decoded frames, sustained scheduling, and aggregate export. The fixture supplies no human pose accuracy or realistic latency evidence.

To also run the two-person integration probe, set the optional clip path before the real-model command. Use the separated control clip recorded above. The probe checks basic detection. The evaluation interface is where annotated comparisons are scored.

```powershell
$env:SEIZURE_DRILL_CLIP = (Resolve-Path '.\private-evaluation\separated-control.mp4').Path
npm run test:inference
```

## Proceeding to full application development

Proceed with scenario data structures and interaction design in parallel. Keep automated assessment and provider selection gated on annotated staged passes. Review overlap misses, identity switches, false posture confirmation and usable coverage together. A yield gain from lowering detection thresholds is only useful if it holds on a separate recording and false confirmations stay within limits the team has agreed to before inspecting the results.
