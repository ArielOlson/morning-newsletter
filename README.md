# The Morning Edit 💛

## Home server migration (November 29, 2026)

Ariel has authorized moving production to her always-on home server. The requested schedule is **05:30 for the full daily edition, 12:00 for a targeted update, and 17:00 for another targeted update**, in **America/New_York**, including daylight-saving changes. These are start times; the old before-05:00 deadline and fifteen-minute target do not apply to the new server schedule. Updates use `gpt-6-luna` with high reasoning and preserve the morning recommendations, photograph, layout and all historical editions.

**Production ownership follows the verified private readiness and activation records.** Keep the existing laptop fallback until the server independently passes runtime, both Gmail accounts, every configured calendar, the authorized preference-source policy, encrypted state/history, publication and live verification checks. Installed software or a successful model reply alone does not prove readiness. Do not mark readiness complete or enable the production timer while required access is missing. After verified cutover, pause both old laptop automations through the app so they cannot publish concurrently.

Follow [server-production.md](docs/server-production.md) for server setup and targeted updates. The earlier Codex Cloud migration remains paused; this is a separate user-owned server. All content, privacy, encryption, durable choices, source coverage and publication checks remain mandatory.

## Temporary saved-preferences mode (November 30, 2026)

Ariel explicitly authorized skipping live Lifestyle chat review for now so the home-server workflow can run without a desktop or browser session. Use the existing evidence-backed private preferences and freshly read encrypted durable user state. This overrides older instructions requiring live Lifestyle discovery/message review for every run while the authorized policy in ignored `config/preference-review.local.json` is active (`version: 1`, `mode: "saved-preferences"`, and the actual `authorizedAt`). An absent policy defaults to live review; invalid authorization must fail closed. It applies to the full morning edition, targeted updates and any research preparation using that policy; all other content, mail, calendar, privacy and publication guards remain required.

Preserve the saved facts, chat inventory, source evidence, successful review checkpoints and their original dates. Do not advance a preference's `checkedAt`, record `chatReview` as completed, erase a recorded coverage gap, or describe saved preferences as a fresh chat scan. Reading the saved profile now does not reverify its historical facts. New preferences mentioned only in other chats will not be discovered in this mode. Continue reading current durable hearts, completions, exclusions, reminders and package stages before selection and publication; never reset or replace that state.

Keep the Lifestyle browser/viewer stopped and disabled, with browser MCP omitted from scheduled jobs. The staged Linux desktop-app package remains inactive; no Linux GUI installation is needed for this mode. Preserve existing private setup for possible future use, but do not resume live-chat setup or silently change this policy. Re-enabling live review requires explicit authorization and complete current coverage verification. The override does not itself certify server cutover or publication success.

## Required durable user state

Ariel requires ALL saved user changes to synchronize across devices and survive clearing browser data. This includes reminders, completion/undo marks, hearts, package Received/Return/Sent Back/Refunded stages and future features. Once due, reminders remain in every daily edition until explicitly completed; an end date does not dismiss them. Browser storage may cache or hold credentials, but is never the sole source of truth for a completed feature.

Use the encrypted state file in private `ArielOlson/morning-newsletter-state`, through the GitHub Contents API with a repository-limited fine-grained token entered by Ariel on each device. Never embed a token in public assets or copy the Mac's gh token into the site. Confirm each durable save before showing success; preserve drafts and old state on failures. Re-read the latest SHA and reapply only the intended mutation on conflicts. Keep deletion/undo tombstones so imports cannot resurrect older choices. Daily publication must never replace or reset this state repository. Verify clean-browser restoration and concurrent-device changes for state-related updates. Until Ariel connects a browser, legacy local data remains readable and new hosted saves require connection; do not claim sync is active on that device.


Ariel’s personal morning newsletter. Rosé Ribbons editorial styling, real venue photography, a tiny Three.js heart, and useful daily information. Plain HTML, CSS, and JavaScript, with Vite for bundling and a small Node script that prepares the edition.

## Start here

Use Node 24 and pnpm 11.19.0 (both are pinned for GitHub).

```sh
pnpm install
pnpm refresh
pnpm dev
```

Open the address printed by the server, normally http://127.0.0.1:5173. Keep the server running while reading locally. `pnpm build` creates a portable static website in `dist/`; `pnpm preview` previews that build. The local editor is available with `pnpm dev`, not the read-only production preview.

## Password protection

The hosted newsletter opens with a password. Save it in Apple Passwords for www.arielolson.com to use Face ID or Touch ID autofill on supported devices. This is encrypted password access, not a native passkey login. The main website is unchanged.

The password is in ignored `config/security.local.json`; do not commit it. On the original Mac, open http://127.0.0.1:5173/__local/privacy-setup while the development server runs to view or copy it. A new checkout needs this private configuration before it can build. Never bypass encryption by invoking Vite directly. See [docs/privacy.md](docs/privacy.md) for security limits, password changes, and history protection.

## Connect Apple or Google Calendar

Add public calendar links to `config/calendar.local.json` (copy `calendar.example.json` on a new checkout):

```json
{
  "urls": ["webcal://your-apple-feed", "https://calendar.google.com/calendar/ical/your-calendar-id/public/basic.ics"],
  "lookAheadDays": 14,
  "includeDescriptions": false
}
```

Apple public `webcal://` links, Google public sharing links with `cid` or `src`, and direct HTTPS iCal feeds are supported. For Google, the public iCal address is under Settings → your calendar → Integrate calendar. A normal Google sharing link only works as a public feed if that calendar is publicly accessible.

The daily task reads both Google primary calendars plus the configured Work and Skating Lessons calendars. Complete fresh connected scans take precedence over public feeds, which may omit private events. Public links remain a fallback. Shared calendars are scanned once, and each configured calendar is labeled in the edition. Duplicate shared events are merged, and each calendar’s check time is visible. The page shows when the connected calendar was checked. A successful scan is valid for up to 26 hours; failed or outdated scans show availability warnings. Details of this fallback are in [docs/daily-refresh.md](docs/daily-refresh.md).

Multiple links, recurring events, cancellations, moved instances, all-day dates, and New York daylight saving are supported. The newsletter never edits your calendar. Today’s plans and the next three upcoming plans are visible on the main page; the full two-week view remains available.

Private calendar links and snapshots are ignored by Git and blocked by the development server. The prepared edition contains displayed plans and delivery updates. Production builds encrypt it before publication. Connection settings, the password, and raw snapshots stay local.

## Deliveries

The daily Codex task scans both configured Gmail accounts for order confirmations, shipping and package notices, merges updates by tracking number, and saves `config/deliveries.local.json`. Every search match is reconciled in a private coverage audit; scans cannot silently drop an order. Delivered packages stay until explicitly marked Received or Refunded. Each package uses three compact rows: a bold merchant/item/status caption, qualification and tracking/email links, and the last update. Received hides it on connected devices in later editions; Show received & refunded provides undo. The same tracking number retains this choice even if the source email changes. Split shipments remain separate. Pickup notices and subscription renewals are identified explicitly. Statuses are email-derived unless a successful official carrier check is recorded. Carrier tracking pages may block automated access; no tracking API credentials are required.

No email is sent, marked read, archived, or changed. Pickup PINs, addresses, and full email bodies are excluded. Connection IDs and private snapshots live in ignored `config/*.local.json`. The page’s **Refresh edition** button refreshes public sources and reuses the latest connector scan; it does not initiate a new Gmail scan. The daily task performs that scan. Snapshots older than 26 hours are visibly marked stale.

## Add something to the newsletter

Use **Made for Ariel → Save across your devices → Connect this device** once per browser. Create a fine-grained GitHub token for **Only select repositories → morning-newsletter-state**, with **Contents: Read and write**; keep other permissions off. Save it privately in Apple Passwords and paste it into the site, never chat. The token is encrypted locally with the newsletter password. Each confirmed reminder, completion, heart, link mark and package choice is stored encrypted in the separate private GitHub repository. Connect another device with the same key and newsletter password to restore those choices. Clearing browser data removes that device's connection but does not delete confirmed GitHub saves. Reconnect to recover them. Renew an expired token in Settings; data stays intact.

Existing browser-only reminders, saved cards, completion marks and package choices are imported when that browser connects. Connect each old browser before clearing it: unimported local data cannot be recovered from GitHub. Reminders stay visible once due until marked complete. A failed save keeps the draft and reports a failure; there is no silent local-only fallback. The local Mac editor continues to write private configuration.

Alternatively, edit `config/events.json` for items you are comfortable committing, or `config/events.local.json` for private items. Both use this structure:

```json
{
  "events": [
    {
      "id": "birthday-dinner-october",
      "title": "Book birthday dinner",
      "startDate": "2026-10-05",
      "endDate": "2026-10-11",
      "remindDaysBefore": 7,
      "note": "Find somewhere cozy.",
      "category": "personal"
    }
  ]
}
```

Dates are `YYYY-MM-DD` in New York. `endDate` is inclusive; omit it for a one-day item. A week is a first and last date. `remindDaysBefore` defaults to 7. Reminders start appearing at their lead time and remain visible after their date until marked complete. Upcoming reminders also appear in the two-week view. IDs must be unique across event files. Optional `url` must be HTTPS. More examples are in `config/events.example.json`; examples are never loaded as real plans.

Tell Codex **“Add [X] to the newsletter for [date or week]”** in this project. `AGENTS.md` records how to save it to the same private config, so future editions pick it up.

## What refreshes

- **Weather:** Open-Meteo’s NYC daily and hourly forecast in Fahrenheit. Rain probability, umbrella advice, clothing context, UV, and useful daytime temperatures. Change location and threshold in `config/preferences.json`.
- **Calendar:** Today and the next 14 days from public Apple/Google feeds or the connected Google snapshot.
- **Reminders:** Date-aware entries in the events config files.
- **NYC sample sales:** Organizer-provided names and date ranges from 260 Sample Sale’s public NYC event feed. Expired and non-NYC events are excluded.
- **NYC discoveries:** Organizer-verified dated events, 260 Sample Sale dates, and MLB’s official Red Sox schedule for NYC venues. Optional RSS research leads remain in source configuration; the refresh no longer downloads unused leads. Undated articles never fill event slots.
- **Finance:** Three substantive stories from Bloomberg, Financial Times, The Wall Street Journal, CNBC, and BBC Business, selected for relevance and publisher/topic variety. The daily task writes concise factual paraphrases and visible takeaways in private config/finance.local.json. Roundup/listicle teasers are excluded; summaries disclose when only a public feed excerpt was available.
- **Deliveries:** Package status from the last successful connected Gmail scan, with direct tracking links.
- **Curated events:** `config/nyc-events.json` can hold events with independently verified dates, category, source, and URL. The local Codex schedule can research these. GitHub deploys the prepared edition; it does not run connector scans or Codex research.

The NYC section shows twenty dated picks as cream photo-and-text rows on burgundy. Every caption includes the event name, dates, cost, neighborhood, useful details, and source link. Favorite artists, Red Sox games in NYC, seasonal events, ordered-brand popups, and sample sales are prioritized. Photos come from organizers, with unavailable images labeled honestly. No category filters or extra click is required to read the details.

Weather failure preserves an earlier forecast only for the **same day**, visibly marked as earlier. Calendar failures never display an empty day as if it were confirmed free. Unavailable sources are reported honestly. Every edition carries a date and refresh time. An older edition displays an explicit notice. Source timeouts and retries are bounded, and edition writes are atomic. A config error preserves the previous edition.

Saved discoveries synchronize through private GitHub state after connection and can outlive an event; check the source before going.

## Daily automation and publication

The live site is **https://www.arielolson.com/morning-newsletter/**, deployed from **https://github.com/ArielOlson/morning-newsletter**.

The laptop fallback retains its November 24 schedule until verified server cutover: evening preparation at **8:10 p.m.** and morning production at **4:10 a.m. America/New_York**. The requested server schedule is **05:30**, **12:00** and **17:00 America/New_York**; see the migration and preference-policy sections above. It scans the connected calendar and shipping emails, refreshes weather and finance feeds, prepares twenty verified NYC picks and season-aware personal ideas, builds, and pushes the finished edition to GitHub. See `docs/daily-refresh.md` for the runbook. The laptop fallback needs the Mac awake, online, with Codex running and GitHub authenticated. After verified cutover, the server owns those runtime requirements and the personal Mac is no longer needed. This is scheduled publication, not continuous live tracking.

After preparing an edition:

```sh
pnpm refresh
pnpm test
pnpm build
pnpm publish:newsletter
```

The publishing script uses the existing `gh` login and a reusable clone at `.cache/publish-repo`. It pulls `main` with fast-forward only, copies an explicit list of source files and `dist/`, commits, and pushes without force. It rejects old or unbuilt editions and stops if the remote project changed since the last publication, so those changes can be reconciled. Publication settings are in `config/publishing.json`.

The active `.github/workflows/static.yml` deploys **only `dist/`** after a push to `main`. It does not regenerate the edition or overwrite connected-account data. Only encrypted editions and their archive index in `dist/data/` are committed so the website receives the full prepared edition behind a password. Private configs, connector IDs, raw email, the working `public/data/` copy, and test screenshots are excluded. Calendar and shipment information is available only after decrypting with the newsletter password.

Each scheduled run must wait for its Pages deployment and run `pnpm verify:live` to decrypt the live `data/brief.enc.json` locally and verify that it matches the prepared edition. The old plaintext endpoint must return 404. A failed push or failed live verification is reported; it is never counted as success. If the Mac misses a run, the website keeps its previous edition and shows its date. GitHub Pages can cache updates briefly.

## Verification

```sh
pnpm test
pnpm build
# With pnpm dev running and Google Chrome installed:
pnpm test:browser
pnpm test:features
pnpm test:privacy
# The requested Playwright CLI is also installed:
pnpm exec playwright-cli open http://127.0.0.1:5173/ --browser=chrome
```

Data tests cover DST, recurrences, excluded and moved instances, all-day dates, reminder windows, weather failures, feed freshness, and sale expiry. Browser tests cover desktop/mobile layout, NYC detail fields, finance and delivery sections, saving, reminder writes, setup dialogs, stale/failure states, and private-file/cross-origin protection. The browser test temporarily creates a reminder and restores the original private file and edition afterward. Run it against the local development server without concurrent editing or refreshes.

## Design & references

`DESIGN.md` records the visual system, based on the Taste workflow and the DESIGN.md approach. The October 23 Rosé Ribbons PDF is the approved redesign. `public/assets/morning.png` and dated artwork remain only for older editions. Fonts are self-hosted. The tiny Three.js accent pauses outside the viewport and respects reduced motion; the page works without WebGL.

Requested references consulted:
- https://github.com/leonxlnx/taste-skill
- https://github.com/Leonxlnx/taste-skill/tree/main/skills/image-to-code-skill
- https://github.com/voltagent/awesome-design-md
- https://vercel.com/kb/guide/claude-managed-agent-vercel
- https://playwright.dev/agent-cli/installation

The Vercel managed-agent article informed the separation between background work, private credentials, and the reading interface. This build uses a simple scheduled Node pipeline; it does not require an Anthropic account, paid agent runtime, or AI API key.

Documentation for operational assumptions:
- https://open-meteo.com/en/docs
- https://github.com/jens-maus/node-ical
- https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule
- https://learn.chatgpt.com/docs/automations?surface=app

## Personal ideas

`config/interests.local.json` stores preferences grounded in user messages and order confirmations. `config/ideas.local.json` holds undated restaurant/activity ideas with stable IDs, source links, photo URLs, and optional `seasonStart`/`seasonEnd` as MM-DD. They stay private and appear only in the encrypted edition. Ideas do not assign a date or time. Legacy `planWeekend`, `preferredWeekday`, and `dateSpecific` entries are excluded. Practical opening restrictions remain in the details.

## Past editions and browser history

Past editions appears beside About your edit. Each date keeps the final prepared edition for that day; later builds on the same day update that date. The index and every historical edition are encrypted. Builds preserve earlier encrypted editions in dist and private local copies in .cache/editions. Current code can render older edition schemas.

Received packages, completed reminders/ideas, saved hearts and opened links synchronize through encrypted GitHub state. Past editions show current marks for their original content. Finished package choices support undo. Clearing browser data requires reconnection, not recreation of confirmed saves.



## Current requirements and efficient execution

`AGENTS.md` is the authoritative current policy for seven-day cooldowns, twenty events, twenty ideas (eight dining/twelve activities, at least eight free/eight paid), discovery and sale limits, durable choices, confirmed return/refund evidence, photography, compact navigation and verified missed-day recovery. Do not use superseded previous-day-only rotation or horizontal carousel instructions.

Follow [the efficient daily workflow](docs/efficient-refresh.md) for resumable stages, paced Gmail scans, research preflight, actual review checkpoints, timings and publication. The connector-backed agent still performs scans and editorial review; these scripts do not gain independent Gmail, calendar or chat access.

The retained laptop fallback can use the two-phase preparation workflow in `docs/efficient-refresh.md`. Its timing target is historical; the new server schedule has no fifteen-minute limit or separate evening-preparation job. Preparation still retains its actual source times and expires normally. The temporary saved-preferences policy changes only the chat-review requirement.

## Laptop fallback until verified server cutover

The November 24 local setup remains the fallback until the November 29 server migration is verified. Retain evening preparation at 20:10 and morning production at 04:10 in America/New_York only until cutover, then pause both laptop automations. The Mac must be awake, online and running Codex, with the required connections available. Aim for complete, live-verified publication before 05:00; sleep, access failures and deployment delays can prevent it. Do not promise operation while the Mac sleeps or with its lid closed, or guarantee the deadline.

The cloud migration approved on November 19 is now paused and was never activated. Do not resume migration, start new cloud tasks or activate cloud schedules without a later explicit request from Ariel. Preserve the existing cloud setup, credentials and repositories as inactive reference; do not delete or rotate them. Website hosting, encrypted operational backups and durable user state remain on GitHub, with all existing privacy and publication checks. Read docs/cloud-production.md for the retained historical setup and verification requirements.

## Newsletter preference sources

The authorized November 30 mode uses the existing private, evidence-backed preferences together with current durable newsletter choices. It does not review Lifestyle chats or discover new additions, and it retains original preference/evidence dates. Live review remains suspended until Ariel explicitly requests it again and access is verified. The earlier Codex Cloud migration stays paused; home-server cutover still requires independent publication verification.
