# Efficient daily refresh

## Home server migration (November 29, 2026)

Ariel has authorized moving production to her always-on home server. The requested schedule is **05:30 for the full daily edition, 12:00 for a targeted update, and 17:00 for another targeted update**, in **America/New_York**, including daylight-saving changes. These are start times; the old before-05:00 deadline and fifteen-minute target do not apply to the new server schedule. Updates use the verified smaller model and preserve the morning recommendations, photograph, layout and all historical editions.

**Cutover is pending verification.** Keep the existing laptop fallback until the server independently passes runtime, both Gmail accounts, every configured calendar, complete active/archived Lifestyle discovery and message review, encrypted state/history, publication and live verification checks. Installed software or a successful model reply alone does not prove readiness. Do not mark readiness complete or enable the production timer while required access is missing. After verified cutover, pause both old laptop automations through the app so they cannot publish concurrently.

Follow [server-production.md](server-production.md) for server setup and targeted updates. The earlier Codex Cloud migration remains paused; this is a separate user-owned server. All content, privacy, encryption, durable choices, source coverage and publication checks remain mandatory.

AGENTS.md contains the current requirements. This runbook changes execution, not coverage, privacy, editorial standards or publication gates. The daily agent still needs authorized connector tools, web research and visual inspection; Node scripts do not independently access Gmail, Calendar or chats. Keep all progress/evidence in ignored `.cache/` or private `config/*.local.json`. Never put credentials, raw messages, personal wishes or screenshots in source commits.

## Laptop fallback until verified server cutover (November 24 setup)

Ariel requested the normal local setup. Local Mac production is primary: keep evening preparation at **20:10** and morning production at **04:10 America/New_York**, adjusting for daylight saving. The Mac must be awake, online and running Codex with the required connections. Aim for complete, live-verified publication before **05:00**; sleep, access failures, throttling and deployment delays can prevent it. Do not promise operation while the Mac sleeps or with its lid closed, or guarantee the deadline.

Cloud migration is paused and was never activated. Do not resume it, start new cloud tasks or activate cloud schedules without a later explicit request from Ariel. Preserve its existing setup, credentials and repositories as inactive reference in [cloud-production.md](cloud-production.md). All content, privacy, durable-state and publication requirements remain unchanged.

## Evening preparation: 8:10 p.m. New York

The user approved preparing research ahead to target a morning run under 15 minutes. This moves work earlier; it does not promise fifteen minutes of total daily work or a cloud runner. Keep the existing four-calendar, two-account, privacy and publication requirements.

1. Use `pnpm research:plan --tomorrow` for tomorrow's shortages. Review today's published exposure history and fresh private state, plus every chat currently in the Lifestyle project. Use the approved complete-history recovery if necessary; never synthesize a missing edition. Existing source facts and the growing reserve remain reusable only after their actual checks.
2. Research tomorrow's twenty events and twenty flexible ideas with the existing quotas, plus **four spare events** (two broader discoveries, two priority picks) and **four spare ideas** (two dining, one free activity, one paid activity). All 48 need official source facts checked within 24 hours of use, suitable real photos, costs, neighborhood and details. Preserve stable IDs and all seven-day exclusions. Inspect sources; successful HTTP responses alone are not evidence of dates, costs or suitability.
3. Curate an independent seasonal header with native dimensions and real source/selection times. Optional `editionDay` reserves the scene for tomorrow without changing its actual first-selection `day`. Inspect the complete original; actual morning phone/desktop inspection remains mandatory. An eligible prior scene can remain with honest original dates.
4. Run `pnpm research:prepare plan --tomorrow`. It writes raw candidates and reserves only to ignored `.cache/prepared/YYYY-MM-DD/research.local.json`; it does not refresh/build/publish any future edition. If selection is short, continue source research and planning until all quotas and spares pass.
5. Run `pnpm research:prepare links --tomorrow`, inspect failed source/photo checks and replace or repair them. After real fact/card-photo/original-header review, run `pnpm research:prepare reviewed --tomorrow`, then `pnpm research:prepare seal --tomorrow`. These commands acknowledge actual work; they never perform the editorial review for you. Changed inputs require replanning/review; availability checks retain their real times. Seal rejects unreviewed, failed, future-dated or old evidence.
6. While researching, pre-review package candidates through the normal paced Gmail queue. If the current day's queue is complete, `package:queue new-scan` may start a genuine evening scan. Reuse completed IDs/reviews and preserve private progress; never manufacture completion. A new morning scan repeats full searches/pages with current times but reads only newly discovered IDs. No email/labels/calendar changes. Do not record morning chat/finance reviews early; those still happen in the morning.
7. Check `pnpm research:prepare check --tomorrow`. Report unresolved preparation/access failures that would prevent the next morning run. A new day does not create an archive until actually published.

## Morning fast path: 4:10 a.m. New York

1. Run `pnpm daily start` immediately, then `pnpm research:prepare check`. This verifies the target day, seal, actual review/source times, unchanged candidate records, current history and private choices. The bundle/review expires after 18 hours; facts expire after 24. New unrelated research does not invalidate it. Current exclusions/completions or newly recorded exposures trigger reselection from the checked reserves. If fewer than 20/20 qualify, report the preparation problem early and retain the last complete published edition; do not enter an unbounded research session or weaken validation.
2. Freshly scan every calendar and drive the Gmail queue for both accounts. Target about 3–5 minutes for a normal package scan; this is variable, not a limit. While waiting on Gmail's global pacing, check weather, overnight developments for the three substantive finance stories, and new user messages in every chat currently in the Lifestyle project. Record actual morning `chatReview` and `financeReview` checkpoints. Any changed wishes/visits must enter private evidence/state through the existing confirmed-save workflow; never infer assistant suggestions as wishes.
3. Recheck the selected source/photo links for cancellations or broken URLs during available waits, replacing from verified reserves if needed. `research:prepare links` reuses only checks under one hour; if rerun, it invalidates the seal and requires a fresh `seal` (without changing source fact times). If facts changed, update the candidate records, replan, perform the relevant actual reviews and reseal. Never mark an HTTP probe as an editorial review. Normally the unchanged overnight bundle supplies recommendationFacts; no redundant forty-card research pass is required.
4. Run `pnpm daily prepare --prepared`. It accepts the sealed evening facts instead of a fictitious morning research timestamp. Current personal scans, finance/chat review, weather/feed refresh, selection tests and encrypted build remain required. It publishes only candidates from the checked bundle. Normal manual `daily prepare` still requires a current-day recommendationFacts review.
5. Inspect the complete built header on phone/desktop, record `pnpm daily reviewed headerPhoneAndDesktop`, then `pnpm daily release --prepared`. The publisher rechecks the exact prepared selection, current private state and history before sending it. Wait for the exact Pages commit and full live verification. Aim to leave 3–5 minutes for assembly/inspection/deployment; service latency can exceed it.

The remaining budget is for current news/chat review overlapped with connector waits. These budgets are a target to measure, not a guaranteed estimate. If progress is unlikely to fit 15 minutes, report the specific exceptional delay; preserve checkpoints and finish required safe checks rather than calling an incomplete edition published. The runner records `morningStartedAt`, `morningCompletedAt` and `morningElapsedSeconds` around the complete scheduled run, including connector work. Never reset the start time to improve a timing report. Preparation is private local data; no secrets, raw mail or draft editions are uploaded.

## Manual full refresh or exceptional recovery

1. Run `pnpm daily status`. Read the saved stage report instead of reconstructing the previous attempt. Use the current New York day; do not fabricate missed editions. If yesterday is absent, the existing complete-history recovery must succeed before selection.
2. Refresh every configured calendar with its actual calendarId/inputIndex, all pages and the configured lookAheadDays. Deduplicate shared calendar IDs. Preserve actual per-calendar times and verify today's events/status. Keep the established snapshot schema in daily-refresh.md. If a connected scan fails after its allowed retry, retain its real check time and record the completed attempts with `pnpm daily reviewed calendarAttempts`; refresh may use the established public-feed fallback. This acknowledgement does not mark a failed scan fresh. Final source/status validation still applies.
3. Use the Gmail queue below. During its waits, research independent public sources and review every chat currently in the Lifestyle project; do not start another Gmail request. Calendar and public-source work may overlap Gmail waits.
4. Run `pnpm research:plan` early. It reads current private choices and the seven-day encrypted history and reports event shortages, price/group availability, missing fields and evidence older than seven days. The inventory report is private. It is a planning aid, not proof that old facts remain true.
5. Replenish beyond the seven-day history, by the groups actually missing. Maintain a rolling surplus, rather than discovering forty cards at the last moment. Check official dates, costs, availability and photographs before selecting. Keep stable identities. `practicalDetails` holds verified opening restrictions/minimums without assigning a visit date; selection includes it in the displayed description. Never copy ambiguous legacy `timing` fields into it automatically.
6. Run `pnpm research:check` to catch failed source/image URLs before assembly. It uses two bounded public requests and reuses successful checks for unchanged candidates for at most one hour. It checks availability and content type; it does NOT verify facts, licenses, whether an image is promotional, or the composition. Inspect sources and photos yourself. A failed probe never advances a card's checkedAt.
7. Discover every current Lifestyle chat using the configured project ID, with complete active/archived pagination, and review its new user messages. Preserve private per-chat evidence, actual coverage times and last reviewed message IDs when available; never invent IDs or use inventory discovery as review completion. Process new messages; earlier assistant suggestions/saving claims are not user preferences. Read current durable exclusions. Only actual user wishes/visits and useful purchased-brand facts belong in the private profile.
8. Research three substantive finance stories from multiple publishers; disclose excerpt-only access. Curate and inspect an independent seasonal header photograph, including native dimensions, season/availability and actual check time. Preserve provenance and historical files; no forced crop, visible caption or generated illustration.

## Paced Gmail bridge

`pnpm package:queue next` returns exactly one claimed connector request or a waiting/review/completed status. Execute that request using the configured account's Gmail connector and then record its result. The queue itself never sends mail or calls a connector. `.cache/gmail-queue.local.json` is the private resumable journal. It retains reviewed immutable IDs, successful pages, actual completion times, pending work and global backoff across both accounts and midnight.

- A ready search includes account, query, id and optional pageToken. Use the query unchanged. The broad discovery query runs for every account; reference groups cover all active order/tracking references without a date cutoff. Only confirmed Received/Refunded choices omit extra reference searches; delivery email status never does. The queue reads current encrypted state at initialization and finalization, retains the full baseline and ledger-only active returns/refunds, and adds queries for newly active undo choices before finalization. The publisher also checks current active references, catching undo changes after the scan. Newly learned references add searches in both accounts. Follow every page. A truncated result is rejected; investigate/split capped coverage without treating it as complete.
- A ready read contains at most ten new message IDs. Read the MIME content through the connector; do not store full bodies in the queue. Reuse previous reviewed immutable IDs. `awaiting-result` means a request was already claimed: record its actual result, not a second speculative call.
- Save a search result privately as `{"requestId":"claimed id","messageIds":["id"],"nextPageToken":"optional token"}`. Omit the token only when pagination is complete. Read results contain the exact requested messageIds. Run `pnpm package:queue record /absolute/private/result.json` immediately after the actual successful connector response; this records the real check time.
- On a connector error, record `{"requestId":"claimed id","error":"RATE_LIMIT_EXCEEDED","retryAfter":"optional seconds or HTTP date"}`. Other transient errors use their code. No success-shaped empty results. After throttling, both accounts stop for at least 60 seconds or longer Retry-After, then get one retry; remaining calls are at least 30 seconds apart. Normal spacing is at least 15 seconds after a completed call. The connector exposes no numeric quota: never probe for one.
- `pnpm package:queue status` shows progress without claiming work. For a genuinely interrupted request whose result cannot be recovered, `pnpm package:queue abandon` consumes its retry allowance and enforces a wait. Never abandon a known success instead of recording it. After a second failure the scan stays blocked and the prior complete snapshot remains untouched.
- Reconcile candidates with evidence: `{"accounts":[{"account":"configured account","reviews":[{"messageId":"id","shipmentIds":["stable parcel id"]}]}],"shipments":[/* minimal evidence-backed updates */]}`. An exclusion uses a specific `excludedReason` instead. Run `pnpm package:queue review /absolute/private/evidence.json`. Preserve item-level cancellations, source aliases, tracking/order identity, explicit email-supported return methods and scoped refund estimates. Do not infer manual Received/Return/Sent Back/Refunded choices or a bank refund from mail.
- Repeat `next` after reviews: new references may require more searches. `pnpm package:queue finalize` writes deliveries.local.json atomically ONLY after version-2 coverage passes for every configured account. It retains unresolved and delivered parcels. Finalizing twice is rejected so metadata enrichment cannot make an old scan look fresh. Metadata-only corrections use the established enrichment flow without advancing checkedAt.
- If a separate fresh scan is explicitly needed later the same day, `pnpm package:queue new-scan` starts it only after the prior scan is complete, retaining its journal/reviews and global pacing. Never use it to bypass a failed request or to restart unfinished work.
- Queue and runner lock files contain a process ID. If interrupted, verify that PID is no longer running before removing only its stale lock; never reset the queue or private state repository.

## Record actual review and assemble

After completing each real review, record its actual time with:

```
pnpm daily reviewed chatReview
pnpm daily reviewed financeReview
pnpm daily reviewed recommendationFacts
pnpm daily prepare
```

These acknowledgements do not perform the review. Never run them ahead of the corresponding work. Finance and recommendation reviews are bound to their input files; changes invalidate them. `prepare` requires today's complete Gmail scan and either today's calendar snapshots or a record of actual connector attempts followed by the existing fallback/status checks and the recorded editorial checks, refreshes public sources, checks source status and recommendation quotas, runs tests and builds only through `pnpm build`.

Inspect the prepared page on phone and desktop, including the complete header photograph, then:

```
pnpm daily reviewed headerPhoneAndDesktop
pnpm daily release
```

The visual review is bound to the actual header selection and built page. Release reuses unchanged, recent preparation stages, always runs the publisher's fresh private-state/remote/coverage guards, waits for the Pages workflow for the exact commit, and verifies live. A changed config, missing output, failed stage, expired refresh or new commit invalidates the appropriate checkpoint. Once daily release succeeds, no additional manual refresh/build/push/verify loop is needed.

The runner records timings and stage outcomes in `.cache/daily/YYYY-MM-DD/run.local.json`. Re-running resumes valid stages; it does not weaken the 90-minute publication freshness limit. The publisher still refuses unreconciled remote changes and force-pushes. The runner retries a recognized transient Pages artifact/hosting failure once per commit, preserving that retry allowance across resumes. Unknown failures, cancellations and a failed retry stop for inspection; retain prepared results and report an unresolved failure.

## Live verification and immutable history

The verifier uses two concurrent checks, a modest shared request interval, one transient retry and a shared cooldown. Gmail uses a separate, much slower queue. All live archives are decrypted and compared; every canonical plaintext endpoint must return a real 404; redirects, 403s and server errors never count as absence. Local assets and hosted photographs are hash-compared, external photographs must load as images. Current/index/page anchors are checked at both ends.

Successful individual checks can resume for at most 15 minutes, only when the prepared build, expected files, site and publication commit match. Completed runs are never reused as a new full verification. Changing a deployment or expiry discards the checkpoint. No old archive is skipped merely because it is old. The summary is `.cache/live-verification/result.local.json`.

Builds authenticate/decrypt existing archives before retaining identical encrypted payloads. New or changed content gets new random encryption; the password and encryption strength are unchanged. Corrupted files or a password mismatch still stop the build. This reduces needless Git changes without deleting history.

## Code-only maintenance

For an explicitly requested code/tooling improvement, `pnpm publish:newsletter --maintenance` can publish without pretending yesterday's edition is new. It compares the prepared current edition, archive membership, timestamps and every historical plaintext against the immutable commit recorded by the last successful live verification (not merely the last push). Any content change fails. It still reads private state, enforces privacy/remote guards, deploys to GitHub and requires exact-commit Pages success plus `pnpm verify:live`. This mode must never substitute for a daily refresh.

The Pages workflow names its uploaded artifact by workflow run and attempt, then waits briefly for that exact artifact to appear before deployment. Retrying cannot confuse an earlier upload with the new attempt. Only the prepared encrypted dist site is uploaded.

Numbered source conflict copies such as `scripts/example 2.mjs` are excluded from source fingerprints and publication. Preserve unexpected copies privately and reconcile the canonical file; never let them reintroduce old instructions or duplicate scripts.

## macOS generated-output location

On this Mac, Documents synchronization recreated hundreds of numbered copies inside `dist`, including encrypted archive copies, during a build. Builds now retain the conventional `dist` path as a local link to `~/Library/Caches/ArielMorningEdit/build-dist-*`, with temporary public staging in the same local cache. The entire previous output is preserved alongside it as `*-previous` during the one-time migration. All canonical current/archive payloads are authenticated and loaded before the move and written unchanged when content is unchanged. This does not move source research or user state, change hosting, or delete historical source assets. The publisher resolves the output link and copies ordinary files to its Git checkout; it never commits the local link. Subsequent builds reuse the same output location and avoid synchronized conflict copies.


## Lifestyle coverage receipt

Before recording `chatReview`, produce the complete current private inventory and per-chat receipts described in [daily-refresh.md](daily-refresh.md#recorded-lifestyle-coverage-for-every-runner). This applies to both the laptop fallback and server. Old marker-only checkpoints are intentionally rejected. Review the actual new user messages and preserve original source times; the validator checks completeness and timing but cannot perform that review.
