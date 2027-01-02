# Security and privacy

**Last checked:** 2 January 2027  
**Android build checked:** `0.2.17-android.17`  
**Dashboard version:** `0.2.17`  
**Published APK:** [SpoonerSystems-0.2.17-android.17-Beta.apk](https://github.com/Log-nx/SpoonerSystems-Android-Beta/releases/download/v0.2.17-android.17/SpoonerSystems-0.2.17-android.17-Beta.apk)

This page is the public security and privacy review for the Spooner Systems Android beta. It explains what the tablet app does, what stays on the device, what can leave it, and what this fork checked. It also explains the original Windows project that this repository still contains, because those files are visible even though they are not installed on a tablet.

The short version: the Android app is a local Star Citizen dashboard. It talks to the game on your own network, and it only uses the internet for optional Social, community market data, and update checks. The Windows programs in this repository are the original PC app. They are not inside the Android APK.

## Result of this check

| Area | Result |
| --- | --- |
| Android permissions | Pass. The published APK requests only `INTERNET`. |
| Android backup | Pass. App backup is disabled. |
| Passphrase storage | Pass. The game telemetry passphrase is encrypted with Android Keystore. |
| APK contents | Pass. The APK contains the dashboard, ship models, and telemetry schema. It does not contain the Windows `.exe`, Python runtime, `dash_server.pyc`, or the signing key. |
| Network policy | Pass. Cleartext internet traffic is disabled. The WebView only loads the packaged dashboard, plus a small allowlist of HTTPS services. |
| Dependency advisories | Pass. The pinned Android Maven packages returned no OSV matches on this date. |
| Dashboard QA | Pass. On this date the telemetry projection tests and the packaged dashboard check passed, including Cargo, Trading, Social on and off, mining sessions, and game actions. |
| Live tablet play | Not part of this automated check. Installing the APK, reconnecting to a game, and using cockpit actions still need a device test. |
| Original Windows backend | Reviewed for inventory, strings, and documented behavior. The Python service is shipped as bytecode (`dash_server.pyc`), so this review cannot prove every internal code path. |

This is a source, package, and behavior review. It is not a guarantee that every future game patch or third-party service will behave the same way.

## What this repository contains

This fork keeps two things side by side:

1. **The Android app**, built from `android/` plus the shared dashboard in `app/`.
2. **The original Windows app** from [CitizenSpooner’s Spooner Systems](https://github.com/citizenspooner/SpoonerSystems-Beta), including `bin/SpoonerSystems.exe`, `runtime/python/`, and `server/dash_server.pyc`.

The Android build copies `app/`, `models/holo/`, and `server/telemetry_schema.bin`. It does not copy the Windows executable, the Python runtime, or the Windows dashboard service.

That split matters. Seeing `SpoonerSystems.exe` or `dash_server.pyc` in the Git repository does not mean those programs run on the tablet.

## What the Android app does

Spooner Systems Beta on Android is a standalone tablet dashboard for Star Citizen.

1. You enter the gaming PC’s private IPv4 address, the game telemetry port, and the in-game telemetry passphrase.
2. The tablet connects directly to Star Citizen’s telemetry service on your local network.
3. The dashboard shows ship, vitals, contracts, and other live game data.
4. If you leave game actions on, cockpit buttons and the Actions menu can ask the game to run an action the game itself advertises.

The app does not install a Windows service, does not read `Game.log`, and does not press keyboard keys on the PC. Game actions go through Star Citizen’s own telemetry action API.

### What stays on the tablet

- Dashboard layout, page choice, and most settings, in the app’s WebView storage.
- The saved game address and port.
- The telemetry passphrase, encrypted with a key that stays in Android Keystore and is bound to that address and port.
- Cargo planner state and the Trading pickup diary.
- The Android mining session log: time, ship, and location when telemetry provides them. The app keeps the most recent 50 sessions.
- Optional Social session data, if you sign in.

Uninstalling the app, or clearing its storage, removes this local data. Android backup is off, so the app is not copied into Android cloud backup.

### What can leave the tablet

The tablet sends data only in these cases.

| When | Where | What |
| --- | --- | --- |
| You connect to the game | Gaming PC on your LAN | Telemetry requests, using the passphrase you entered. Star Citizen’s telemetry transport is not encrypted, so use a trusted private network. |
| Social is on | `https://party.citizenspooner.com` | Friends, parties, looking-for-group, orgs, and related Social features from the original Spooner party service. |
| You sign in | Discord or Twitch, through the tablet browser | Sign-in happens in the browser. The app never asks for those passwords. |
| You open Cargo, Trading, or Map prices/shops | `https://api.uexcorp.uk` | Public community market data. Requests omit cookies and referrers. |
| Trading shows a listing photo | `https://cdn.uexcorp.space` | The listing image only. |
| You tap Open on UEX | `https://uexcorp.space` | The tablet browser opens the UEX page. |
| Update check | `https://api.github.com` | The app reads this fork’s public release list. It does not download or install an update by itself. If a newer beta exists, Download APK opens the GitHub download in the browser. |

Social is optional. Turn it off under **Settings → Social and Account** if you do not want the tablet to contact the party service.

When Social is on and you are in a party, the original Spooner Social client can share live party details such as player name, ship, and in-game location with that party. That is the same Social model described in the upstream [LICENSE](LICENSE). This Android fork does not operate the party server. CitizenSpooner does.

UEX can see the tablet’s internet address, as any website can. The Android market client does not send the game passphrase, Social session, or player name to UEX.

### What the Android app does not do

- It does not request camera, microphone, location, contacts, storage, or overlay permissions.
- It does not take screenshots of the game.
- It does not read the clipboard.
- It does not send crash reports or mining screenshots.
- It does not run the Windows **COUNT ME** daily usage ping. That setting belongs to the Windows app.
- It does not include ads, analytics SDKs, or a hidden second network channel.
- It does not talk to Cloud Imperium’s servers.

Some Windows dashboard files are still packaged because the tablet reuses the same dashboard. Those Windows-only paths stay inactive on Android. For example, mining scan sharing needs a game screenshot from the Windows app, and the Android app has no screenshot permission.

## Android security checks

These are the checks this fork runs for the tablet app.

### Package and signing

- Package name: `com.spoonersystems.androidbeta`
- Version checked: `0.2.17-android.17`, version code `17`
- Minimum Android: 11
- Signing certificate SHA-256: `4a6f52d61afb230c5c80b8974fb08064fceb9585ed4a59e5626025bc64926d20`
- Published APK SHA-256: `313c0a526c6fa3fbe97cf4b8aa189badcec6c0d2a3b1bd1deeb994797ab48ef9`

The certificate matches the previous Android betas from this fork, so an existing install can update in place and keep saved settings.

### App hardening

- Only `INTERNET` is requested.
- Backup is disabled.
- Cleartext internet traffic is disabled.
- The WebView cannot open local files or content providers.
- Mixed content is blocked.
- Dashboard pages are served from one packaged origin.
- The dashboard content security policy allows bundled scripts, the Social origin, and the UEX API and photo hosts.
- The native bridge uses an origin-bound message port.
- Other websites cannot load inside the dashboard, except the allowlisted Social and UEX hosts.
- Discord and Twitch sign-in, and UEX listing pages, open in the tablet browser after a tap.
- Game actions require the tablet action setting, a live game connection, and an action the game currently advertises. You can turn actions off under **Connection**.

### Network allowlist

The WebView may use:

- the packaged dashboard origin
- `https://party.citizenspooner.com` for Social
- `https://api.uexcorp.uk` for allowlisted UEX GET requests
- `https://cdn.uexcorp.space` for listing photos
- GitHub, from the native update checker, not from the dashboard page

UEX query strings are limited to the catalog and listing lookups the Cargo and Trading pages need. Other hosts are blocked.

Party, UEX, and GitHub connections trust the device’s system certificates only. Other HTTPS connections also trust certificates the tablet owner has installed.

### Local game connection

The tablet only accepts a private IPv4 address: `10.0.0.0/8`, `172.16.0.0/12`, or `192.168.0.0/16`. The passphrase is sent to the game as the telemetry bearer token. It is not written into the dashboard page.

### Build and release checks

For this review on 2 January 2027:

- rechecked the published signed APK hash, signature, permissions, and archive contents
- re-ran the telemetry projection tests
- re-ran the packaged dashboard check across the current pages, including Cargo and Trading
- re-queried OSV for the pinned Android Maven packages
- reviewed the Android sources and the original Windows files that remain in this repository

The signed APK was published on this fork only. The GitHub Actions workflow builds an unsigned APK for inspection. Signing stays local so the same certificate can update earlier betas.

You can compare the release asset hash with the SHA-256 above.

## Original Windows project in this repository

The original Spooner Systems app is a Windows dashboard. It is useful to describe because this fork is based on it, and because people reasonably want to know what those extra files are.

### What the Windows app is

On a gaming PC, Spooner Systems runs:

- `bin/SpoonerSystems.exe`, a WebView2 window built from the readable source in `src/SpoonerSystems.cs`
- a local Python service, shipped here as `server/dash_server.pyc`
- an embedded Python runtime in `runtime/python/`

The Windows app reads Star Citizen files and telemetry on that PC, shows the dashboard, and can press a game keybind when you tap a dashboard button and Star Citizen is the foreground window. The upstream [LICENSE](LICENSE) describes that behavior in the project’s own words.

### What the Windows app can access

From the readable C# source, the Windows license, and strings in the Python bytecode, the Windows app can:

- read game files such as `Game.log`, settings, and keybinds
- connect to Star Citizen telemetry on the same PC
- press an allowlisted keybind after a user tap, and only while the game is in front
- optionally read the game screen for mining or map helpers, using Windows OCR
- use the clipboard for the game’s `/showlocation` command when you press the matching map button
- serve the dashboard on the local PC, and optionally to another device on the same private network if you turn that on

Those Windows features are normal for the PC app. They are also the reason this Android fork does not ship the Windows runtime.

### What the Windows app can send

The upstream license lists the Windows network cases in full. In brief, the PC app can contact:

- the Spooner party service, for Social and related optional features
- UEX, when you ask for prices or shops
- GitHub, for update checks and downloads
- the developer, only when you choose to send a report

The Windows **COUNT ME** setting can send a random install number and the app version once a day. That is a Windows setting. The Android app does not use it.

### Limits of the Windows review

`src/SpoonerSystems.cs` can be read directly. `server/dash_server.pyc` is compiled Python bytecode. This review inventoried that file, extracted its strings, and compared them with the license and dashboard code. It did not fully decompile the service or capture live Windows traffic.

`MANIFEST.txt` and `MANIFEST.sig` are the upstream Windows update integrity files. They are part of the original project’s update process. They are not used to install the Android APK.

This fork does not publish the Windows app. Official Windows downloads remain with the original project.

## How to check a download

1. Download the APK only from [this fork’s Releases page](https://github.com/Log-nx/SpoonerSystems-Android-Beta/releases).
2. Confirm the file name is `SpoonerSystems-0.2.17-android.17-Beta.apk`.
3. Compare the SHA-256 with the value on the release page and on this document.
4. After install, Android should show that the app can use the network. It should not ask for camera, microphone, or storage access.

If a file hash does not match, do not install it.

## Scope and next checks

This document will be updated when the Android app, the packaged dashboard, or the original project files in this repository change in a way that affects privacy or security. The date at the top is the last completed review.

Questions about the Android beta belong on this fork. Questions about the original Windows app and the party service belong with [CitizenSpooner’s project](https://github.com/citizenspooner/SpoonerSystems-Beta).
