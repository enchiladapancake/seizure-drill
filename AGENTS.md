# Seizure Drill

- Vision Lab is a local computer vision lab. Keep the app small and preserve the independent vision, recognition, media, evaluation, and UI boundaries described in the README.
- This project supports educational rehearsal. Do not add emergency instructions, medical advice, clinical certification, or claims that pose estimation verifies safe technique. Use consenting participants in safely staged demonstrations only.
- Keep camera frames, video, landmarks, role assignments, and diagnostics in browser memory. Never upload them, add analytics, or persist them without an explicit feature request and privacy design. Prepare pinned model files with `npm run models`.
- Treat detection order as transient. Track identity across source timestamps with explicit ambiguity and expiry. Withhold role-linked posture evidence whenever the association is uncertain.
- A provisional geometric track may persist across partial views. Never reapply a suspended role after disputed or prolonged association without explicit operator confirmation.
- Keep manually authored ground truth separate from model output. Store private recordings and labels in `private-evaluation/`. Only the explicit private-label export may contain timestamped participant positions. Benchmark reports contain aggregate metrics and settings.
- Use source timestamps in milliseconds. Start a new tracking segment at a seek, replay, source replacement, or provider restart. Distinguish observations from assessments.
- Future scenario criteria must support confirmed, missed, and unable-to-verify outcomes. Protocol definitions need an identified version and sources. Keep clinical content and evaluation outside media and model adapters.
- Allow one frame in flight. Drop superseded frames, abort obsolete work, and release streams, object URLs, workers, and pending callbacks when the source stops.
- Use strict TypeScript, the lockfile, and the existing formatter and lint rules. Run `npm run check`, `npm run build`, and `npm run test:e2e` for changes that affect the lab. Report synthetic tests separately from real inference and staged validation.
