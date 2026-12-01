# Home server production

Ariel requested this migration on November 29, 2026. The laptop remains the fallback until the checks below pass and cutover is recorded privately. Codex Cloud remains inactive. Server addresses, account bindings, tokens, passwords and browser sessions belong only in ignored private configuration.

## Schedule and scope

Use America/New_York, including daylight-saving changes:

| Start | Work | Model |
| --- | --- | --- |
| 05:30 | Complete new daily edition, required research, personal scans, checks and publication | Verified full-production model |
| 12:00 | Update changed calendar, packages, weather, reminders and finance | gpt-6-luna, high reasoning |
| 17:00 | Same targeted update | gpt-6-luna, high reasoning |

These are start times, not promised finish times. They supersede the older 04:10/20:10 laptop schedule and before-05:00 publication target after cutover. There is no fifteen-minute runtime requirement. Verified prepared research can be reused within its original limits; otherwise the morning run performs research. There is no additional server evening-preparation job unless Ariel requests one.

The full edition retains the current AGENTS.md requirements: 20 dated events, 20 ideas with eight dining/twelve activity and the required price mix, seven-day cross-section cooldown, discovery/sale caps, independent real photography, complete mail/calendar coverage, the authorized preference-source policy, durable state, historical archives and exact live verification. New research never fabricates a missed edition.

Targeted updates preserve all morning recommendation identities, content, exposure history, photography and editorial structure. They require today's published edition, fresh complete calendar/package coverage and the current authorized preference-source check. A missing morning edition blocks the update; it does not trigger a second full research run. Check finance and other selected sources honestly. Unchanged facts produce a private completed check with no build or push. Return/refund evidence and all saved choices retain their established rules. Failed sources preserve the previous successful edition.

## Temporary saved-preferences policy (November 30, 2026)

Ariel authorized skipping live Lifestyle chat review for now and using the existing saved preferences. This supersedes the earlier live discovery/message-review requirement for the server's full edition and targeted updates. It does not waive any other source, recommendation, privacy, durable-state or publication check.

The ignored `config/preference-review.local.json` records `version: 1`, `mode: "saved-preferences"` and the actual authorization time in `authorizedAt`. Absence defaults to live review; invalid policy must fail closed. Preserve `config/interests.local.json`, existing chat inventory, original evidence/check times and successful/partial coverage checkpoints. Never replace them with empty data or advance old preference timestamps to pass freshness checks. New preferences stated only in other chats will not be discovered in this mode.

After actually consulting the saved profile, use `pnpm daily reviewed preferencesReview` for a full run, or `pnpm daily:update reviewed preferencesReview --slot noon` (or `evening`) for an update. The separate private `.cache/preferences-review.local.json` binds the policy/profile fingerprints, records the actual saved-profile use check as `checkedAt`, retains the original profile time as `sourceCheckedAt` (or null), and explicitly records `liveChatReviewSkipped: true`. This is not a chat scan, a new fact check or proof of current Lifestyle coverage. Do not run `reviewed chatReview` in this mode.

Freshly read the private encrypted user state before selection and immediately before publication. Preserve and honor current hearts, completions, exclusions, reminders and package choices. Production jobs remain read-only consumers of that state.

Keep the Lifestyle Chrome service, temporary viewer and optional native Linux app setup inactive; disable the browser MCP configuration for scheduled jobs. No Linux GUI or ChatGPT browser login is required for saved-preferences mode. This does not remove ordinary newsletter phone/desktop/photo validation. Retain staged private browser/app setup for possible future use without installing or launching it. Re-enable live review only after explicit user authorization and verified complete current coverage. This preference policy does not replace the independent cutover checks below. Read the private readiness and activation records and the actual timer state to establish the current producer; do not infer activation from this document.

## Private runtime and readiness

Use the server's own Codex and GitHub logins. Never copy a laptop login token or browser profile. Transfer only necessary private working inputs over authenticated SSH; retain their restrictive permissions and existing newsletter password. The working directory contains decrypted input data and must remain private. Public GitHub receives only the existing allowlisted sources and encrypted dist data.

The server requires Node/pnpm, gh, Codex and working safe command execution with its own authenticated mail/calendar connections and the saved-preferences policy above. It does not require a ChatGPT GUI, browser session or forwarded laptop connector. [server-lifestyle-browser.md](server-lifestyle-browser.md) is inactive reference for a future explicitly authorized live-review attempt. Never disable AppArmor, weaken command/browser sandboxing or expose development/browser ports publicly.

`config/server.local.json` has version 1, enabled, timezone, absolute codexExecutable/pnpmExecutable, morningModel/morningReasoning, updateModel/updateReasoning, and the optional Lifestyle-browser setting, which must remain false in saved-preferences mode. Keep enabled false during setup. Real evidence in `.cache/server/evidence/` supports `.cache/server/readiness.local.json`; it binds this host, working directory and exact configured accounts/calendar/project scope. Installation, inventory discovery and model self-reports cannot substitute for actual checks.

Before activation verify:

- Both selected models execute safely and use the server's authenticated connections.
- Every configured Gmail account completes the required paginated discovery/reference review, with the normal global pacing and retention audit.
- Every configured calendar completes its full look-ahead window, deduplicating shared IDs and retaining actual scan times.
- The explicit saved-preferences policy and real saved-profile-use receipt validate, preserving original source dates and evidence. In this mode, inaccessible live Lifestyle coverage is not a cutover blocker and must not be reported as completed. If live review is later re-enabled, complete current active/archived discovery and message review become required again.
- The current encrypted edition, every historical edition/index, and durable user state decrypt and validate. Do not reset state or import private-archive Git history.
- The server independently runs the full production and exact-commit Pages/live verification flow without a laptop, interactive prompt or missing tool. Confirm actual publication write access, not only repository visibility.

Only record successful evidence after these checks occur. The daily tasks independently repeat their source and publication gates; the readiness record does not mark future scans fresh.

## Commands and publication

The full run uses `pnpm daily start`, real scans/reviews, `pnpm daily reviewed preferencesReview` after consulting the saved profile, `pnpm daily prepare` and `pnpm daily release`. Use `--prepared` only with a valid checked bundle. Record actual phone/desktop inspection before release. The runner changes deadline reporting only when invoked with a valid server-run lock and scheduled morning context.

At noon and 17:00 the systemd service starts the update itself. It checks the published branch, decrypts and compares the verified morning edition, and reads current private choices with the server's GitHub login. Only a successful start creates the update checkpoint. Startup diagnostics in the slot's private `startup.local.json` identify the failed check. An access or decryption error requires attention. A recognized temporary connection failure can retry once within the launch window.

The service starts the paced package queue, then runs the approved update model for connector and editorial work. Both Gmail accounts and all configured calendars must have fresh coverage. The model also checks finance and the authorized preference sources. At queue finalization the service reads current choices again. If another device has made a package active, the model searches the added references before finalization. The service checks all five update sections, builds any changed edition, and renders it on phone and desktop. An actual visual review precedes release. The service rereads private choices, publishes, waits for Pages at the exact commit, and checks the live encrypted edition and archives. An unchanged edition still requires the source coverage and verification receipts.

The individual commands used for an update take the matching slot:

```sh
pnpm daily:update start --slot noon
# Complete actual fresh source checks and consult the saved preference profile.
pnpm daily:update reviewed preferencesReview --slot noon
# After actual current finance review, when finance is selected:
pnpm daily:update reviewed financeReview --slot noon
pnpm daily:update prepare --slot noon --sections calendar,deliveries,weather,reminders,finance
# Only when a changed edition was built and inspected:
pnpm daily:update reviewed headerPhoneAndDesktop --slot noon
pnpm daily:update release --slot noon
```

Use evening instead of noon for the 17:00 slot. Check status to resume; never overwrite an unfinished candidate or reset its genuine start time. The release path uses `pnpm publish:newsletter --incremental`, verifies the immutable published baseline, rereads private choices, preserves historical encrypted bytes and waits for exact Pages/live verification. Maintenance mode is not an update or daily-production shortcut.

## Inspect the built edition

After the normal `pnpm build`, run `node scripts/inspect-edition.mjs`. This opens the local encrypted build on loopback in sandboxed headless Chrome, checks phone/desktop layout and complete header-photo proportions, and writes private captures under `test-results/edition-inspection/`. It does not visit ChatGPT, use a signed-in profile or require a GUI/viewer/user takeover.

Actually view `phone.png`, `desktop.png`, `phone-photo.png` and `desktop-photo.png` using the agent's image-viewing tool. Confirm the complete photograph, truthful alt text and both layouts are suitable before recording `pnpm daily reviewed headerPhoneAndDesktop`, or the matching `daily:update reviewed headerPhoneAndDesktop --slot noon`/`evening`. The script's `render.local.json` deliberately says `editorialReviewComplete: false`: successful rendering is not editorial approval. Original-photo/source review and all existing image requirements still apply. Keep captures, rendered personal content and receipt private; never commit them.

## Installing the schedule

After readiness passes, generate inert profiles with `node scripts/server-runner.mjs profiles`. On Linux, install the generated service/timer in the user's systemd directory, reload that user manager and enable the timer only at cutover. User lingering keeps it available after SSH logout. Verify the server's power/sleep settings and network; do not assume a laptop-shaped server stays awake with its lid closed. No Docker or public port is required.

The timer checks the explicit New York schedule each minute. Full morning starts have a two-hour catch-up window; updates have a one-hour window. It never replays a previous day's slot. A whole-run lock prevents overlapping jobs, and publication has its own atomic lock. Idempotent slot journals prevent double publication. One recognized transient transport retry is allowed. A verification-only retry can outlast the launch window but remains bounded by the original job deadline (four hours for a full run, ninety minutes for an update); it never reruns the model or starts another publication. Missed slots are recorded and never replayed. Coverage/authentication failures stay blocked for investigation. Provably dead same-host locks are quarantined using boot, process-start and PID-namespace evidence. Active or unverifiable locks remain protected and produce an actionable status; never delete an active lock or relabel a failed run successful.

Pause both old laptop automations through the app only after server verification. Confirm no second producer remains enabled. Keep the laptop files and inactive cloud setup for recovery. If cutover is blocked, preserve the existing fallback and report the exact missing access; do not claim that laptop-independent production is active.

## Operations

`node scripts/server-runner.mjs status` reports configuration, next slot, lock presence, today’s outcomes, needsAttention and notificationsConfigured. The latter remains false until a notification channel is actually configured. Private journals in `.cache/server/runs/` record verified/unchanged/blocked outcomes. `.cache/server/events.local.jsonl` contains bounded status codes, never mail or model/tool transcripts. A successful Codex response is not publication success: the wrapper independently verifies release records, the exact Pages commit and the complete live encrypted archive.

Investigate blocked runs using these private records. Do not treat this local status log as a configured phone alert. A later notification channel requires explicit setup; do not send email or chat messages without authorization. Preserve unfinished work and the last complete live edition during failures.
