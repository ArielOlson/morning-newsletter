# Lifestyle review on the home server

This is the isolated browser transport for the Linux home server. It does not make the home server ready for production by itself. The daily Lifestyle requirement still includes complete current active **and archived** project membership, followed by actual new user-message review in every matching chat. Missing access blocks publication. Saved inventories, old exports and successful reviews of only three chats are not substitutes.

## Components and private data

Use the official [`@playwright/mcp`](https://github.com/microsoft/playwright-mcp) package pinned to `0.0.86`, with its exact Playwright dependency. At preparation this release depends on `1.66.0-alpha-2026-11-18`; do not silently mix it with the newsletter's browser-test version. The separate `.cache/server/browser/runtime/package-lock.json` pins the resolved runtime. The browser is official Google Chrome stable at `/opt/google/chrome/chrome`, which has Ubuntu's supported AppArmor profile. The helper rejects a non-root-owned or group/other-writable executable. Review tool upgrades separately and repeat browser/sandbox/access checks after browser updates.

`scripts/server-browser.mjs serve` runs one headful Chromium profile on Xvfb display `:95`, with `chromiumSandbox: true`, Xauthority authentication and no X TCP listener. Its CDP endpoint is `127.0.0.1:9225`. A separate `mcp` process connects over loopback. No port is opened on a LAN or Tailscale interface. Do not use `--no-sandbox`, disable AppArmor/user-namespace protection globally, or expose CDP to the network. Playwright's sandbox option and dependencies are documented in its [browser launch reference](https://playwright.dev/docs/api/class-browsertype#browser-type-launch-option-chromium-sandbox) and [browser installation guide](https://playwright.dev/docs/browsers).

All runtime state is in ignored `.cache/server/browser/`: private browser profile, Xauthority, viewer password, lock, MCP configuration and bounded temporary output. Directories are mode 0700, files 0600. Never publish or include these in the encrypted operations handoff: login sessions and browser cookies are not newsletter preferences. Do not import a laptop profile, cookies, credentials, desktop bridge or token. Ariel signs into ChatGPT directly in this server's browser once; session expiry may later require another sign-in. The server must function after the personal Mac and SSH viewing tunnel disconnect.

Browser session recording, automatic snapshots and page-provided WebMCP tools are disabled. Automatic MCP snapshots can create YAML files, so after navigation use `browser_snapshot` explicitly **without a filename** to return visible UI text inline. Do not request console/network dumps, cookies, local storage, authentication tokens or hidden APIs. Use visible UI/accessibility snapshots and ordinary browser navigation. All Lifestyle access is read-only: never send a chat message, edit a message, change a title/project, archive/unarchive/delete a chat, or change settings during a review. Do not save full chat transcripts or screenshots; keep only the minimal authorized preference evidence in the established private profile/checkpoints. The server task drains tool output rather than persisting transcripts.

## Installation

The runtime runs as the existing server account, never root. First inspect Ubuntu's package simulation. On Ubuntu 26.04 the initial list is based on Playwright's published Ubuntu 24.04 Chromium dependencies; availability and actual browser launch must be checked on the target host:

```sh
sudo apt-get install bubblewrap xvfb x11vnc novnc websockify xauth \
  fonts-liberation fonts-noto-color-emoji \
  libasound2t64 libatk-bridge2.0-0t64 libatk1.0-0t64 libatspi2.0-0t64 \
  libcairo2 libcups2t64 libdbus-1-3 libdrm2 libgbm1 libglib2.0-0t64 \
  libnspr4 libnss3 libpango-1.0-0 libx11-6 libxcb1 libxcomposite1 \
  libxdamage1 libxext6 libxfixes3 libxkbcommon0 libxrandr2
```

Install official Google Chrome stable through its authenticated APT repository with a repository-scoped `Signed-By` keyring. Use the reviewed administrator installer staged at `.cache/server/setup/install-google-chrome.sh` during migration. It verifies the active fingerprint published on [Google's Linux repository page](https://www.google.com/linuxrepositories/), refuses existing Google configuration that needs review, and never changes global AppArmor or user-namespace settings. It preserves unrelated repositories. This requires an administrator step; the regular browser then runs as the unprivileged server account.

Install the MCP runtime into an explicit standalone package directory, so npm cannot walk upward to the newsletter package:

```sh
umask 077
node scripts/server-browser.mjs init
node -e 'require("fs").writeFileSync(".cache/server/browser/runtime/package.json", JSON.stringify({name:"morning-edit-private-browser",private:true,version:"1.0.0"}))'
npm install --prefix .cache/server/browser/runtime --save-exact --ignore-scripts \
  --no-audit --no-fund @playwright/mcp@0.0.86
node scripts/server-browser.mjs serve
```

For subsequent installs use the retained private lockfile with `npm ci --prefix .cache/server/browser/runtime --ignore-scripts`. Do not overwrite an existing runtime manifest/lockfile during routine runs. Chrome security updates use the official signed APT repository.

The initial sandboxed launch of Playwright's downloaded Chromium failed under Ubuntu's restricted unprivileged user namespaces. A bubblewrap profile fixes Codex's command sandbox, not Chromium. The selected official Chrome location uses the distribution-supported AppArmor profile instead. If its sandboxed launch fails, stop and fix the host/browser installation with the administrator; never change the launch to an unsandboxed browser or change a global restriction as a fallback. Check the actual running browser command and `chrome://sandbox` before certifying the runtime. [Chromium documents this Ubuntu distinction](https://chromium.googlesource.com/chromium/src/+/main/docs/security/apparmor-userns-restrictions.md).

For unattended operation run `serve` under a dedicated systemd **user** service with the existing linger-enabled account and `UMask=0077`. It must start independently of SSH. Keep its restart policy bounded and use systemd's default control-group shutdown so browser/Xvfb children stop with their service. The service owns the browser; tasks attach with `mcp`. Never start two browsers against the same profile. An exclusive kernel `flock` is held only while the helper's pipe remains open; it releases after a crash or reboot even if `owner.lock` remains on disk. Do not delete that file to break an active lock, or remove Chromium profile locks blindly. If an unrelated process owns the selected X display, fail and inspect it rather than kill arbitrary processes.

## One-time visible sign-in

The optional viewer uses [noVNC](https://github.com/novnc/noVNC) and websockify. Start the temporary viewer:

```sh
node scripts/server-browser.mjs viewer-auto
```

This generates a separate temporary viewer password, supplies it through stdin to x11vnc and puts it in a private viewer page for automatic authentication. It is never a ChatGPT/newsletter password, never printed, and never placed in process arguments. The viewer page and password file are deleted when the viewer stops. The page must only be accessed through the authenticated SSH tunnel. The viewer listens only on `127.0.0.1:6085`; x11vnc uses loopback port `5925` and requires the private password file. Open an authenticated SSH tunnel from the personal device, substituting the private configured server account:

```sh
ssh -N -L 127.0.0.1:6085:127.0.0.1:6085 user@home-server
```

Visit `http://127.0.0.1:6085/` and sign into ChatGPT directly in the displayed server browser. The viewer itself needs no extra password entry. Do not send ChatGPT credentials to an agent. Stop the viewer and its SSH tunnel after returning control. The persistent browser service stays on the server. Viewing is temporary; daily jobs do not need VNC or the personal Mac. The manual `viewer-password` and `viewer` commands remain available for an administrator who prefers a separate interactive viewer password.

### Sign-in through a normal browser

Google can reject sign-in from a browser controlled by automation. Its [supported-browser guidance](https://support.google.com/accounts/answer/7675428?hl=en) recommends a supported browser controlled by a person. If that happens, stop automation for sign-in; do not hide automation flags, spoof a user agent, inject stealth scripts, weaken security or change the account's sign-in provider.

After the user has returned control and the coordinator explicitly begins the switch:

1. Stop the temporary viewer, then stop `morning-edit-browser.service`. Confirm its process group is gone. Keep production newsletter schedules disabled during setup.
2. Start `node scripts/server-browser.mjs manual-login` under a temporary user service with the same private working directory, `UMask=0077`, and control-group shutdown. It launches the root-owned official Chrome executable directly, with only the private profile path, window size and `about:blank`. It does not import Playwright, expose a debugging port, set automation flags, change the user agent or disable the sandbox. It refuses to run if the normal automation endpoint is still available. The profile lock prevents concurrent owners.
3. Start `viewer-auto` again and hand the visible normal browser to the user. The user navigates to ChatGPT and completes sign-in using the account's existing provider. During takeover agents must not inspect, navigate or automate the browser. No credentials are copied from another device.
4. When the user explicitly returns control after signing in, stop the temporary viewer and normal-browser service cleanly, then restart `morning-edit-browser.service`. This opens the same server-owned profile; no cookie export/import is performed. Confirm authenticated access and actual folder/message coverage. Sign-in success is not yet proof of unattended review.

This is an ordinary user-controlled sign-in attempt, not a guarantee that the identity provider will accept the environment. If the provider still refuses, preserve its exact error and stop; do not bypass its challenge or claim access succeeded. The server cannot publish a complete daily edition until mandatory Lifestyle access is verified.

## Task-specific Codex wiring

Use per-invocation Codex configuration for the newsletter runner, rather than replacing `~/.codex/config.toml` or affecting unrelated tasks:

```text
-c mcp_servers.lifestyle_browser.command="/home/SERVER_USER/.local/bin/node"
-c mcp_servers.lifestyle_browser.args=["/home/SERVER_USER/morning-newsletter/scripts/server-browser.mjs","mcp"]
```

Pass these as separate process arguments with their TOML strings intact, not through an interpolated shell command. Confirm the local Codex version accepts the configuration and actually exposes browser navigation/snapshot tools. A configured entry or working CDP port alone is insufficient.

## Required review and coverage proof

1. Resolve the Lifestyle project from private `connections.local.json.preferenceChatProject`, never a public hardcoded identifier. In the signed-in UI, verify the current project identity rather than relying on its displayed title alone.
2. Fully load the active project/chat inventory, following every visible page or load-more control and scrolling virtualized lists to a verified end. Collect stable chat links/IDs and current project membership privately. Counts alone and the old saved list are insufficient; discover additions and moves each run.
3. Inspect the application's archived-chat UI and fully paginate/load it. For every potentially matching archived chat, establish current project membership through the UI. Do not infer membership from titles, old assignments or old snapshots. If archived membership cannot be established through supported UI, mark archived coverage unavailable and block readiness/publication. Do not unarchive, move or edit a chat merely to inspect it.
4. Review actual new **user-authored** messages in every currently matching active or archived chat. Load history back to its last previously reviewed message/checkpoint; review relevant earlier history if no checkpoint exists. Distinguish user messages from assistant suggestions and assistant claims that something was saved. A navigated page or chat title is not a completed review.
5. Retain only explicit newsletter-relevant interests, wishes, visits, preferences and specifically requested reminders, with minimal chat/message evidence and actual review times in private storage. Leave unrelated sensitive content out. Preserve already confirmed useful facts when a chat leaves Lifestyle, but stop reviewing that chat as part of the project.
6. Record inventory discovery separately from per-chat message review. Store actual active/archived pagination completion, required/reviewed chat IDs, gaps and real checkpoint times privately. Compare required and reviewed sets exactly; do not let one successful review imply all chats succeeded. Never manufacture message IDs or infer an unchanged chat solely from its position in a sidebar.
7. Confirm any authorized durable preference writes using the existing encrypted GitHub workflow. This browser helper never writes the durable user-state repository or resets preferences. Reread current durable exclusions/state before selection and publication.

Before cutover, demonstrate complete review on the server, close the viewer/tunnel and disconnect the personal Mac, then repeat discovery and a bounded actual user-message read from an unattended server task. Keep evidence private, with real timestamps. Verify that no tool depends on the desktop app or a laptop pipe. A login challenge, expired session, inaccessible chat, ambiguous archived membership or changed UI must fail closed with `CHAT_COVERAGE_INCOMPLETE` or `AUTH_REQUIRED`, preserve the last complete edition and request only the specific missing access. Never label a profile-only or partial test as production-ready.
