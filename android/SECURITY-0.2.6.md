# Android 0.2.6 changes and security review

The Android beta integrates dashboard 0.2.6 from the fork’s `main` at `55be00e`. APK version `0.2.6-android.10` uses the existing app ID and signing certificate, so it can update the 0.1.79 beta in place on Android 11 or later.

## Android changes

- The new dashboard shell takes cockpit, vitals, event, and contract data from the tablet’s direct telemetry client. **Connection** opens the existing saved connection settings. The app keeps the same settings store and reconnect path.
- **Actions** opens the game’s advertised action catalog. Cockpit controls use game-native IDs, with press or hold support where the game advertises it. Android Back dismisses menus or backgrounds the dashboard. Scaling was checked in landscape, portrait, and split-screen sizes.
- The package uses the Three.js assets supplied by the upstream dashboard. Social uses the 0.2.6 offline view on Android. Online party sign-in is desktop-only for this build.

## Security checks

- The signed manifest requests only `INTERNET` and disables Android app backup. The saved passphrase remains protected by Android Keystore. The APK archive check found the dashboard and telemetry schema and no Windows executables, Python bytecode, or signing key.
- The WebView serves packaged resources under one app origin. Navigation and resource requests outside the app origin are blocked. File and content access and mixed content are disabled. The dashboard’s content security policy limits script execution to bundled scripts and hashed inline blocks, and limits requests to the app origin.
- The native bridge uses an origin-bound message port. Game actions require the tablet’s action preference, a live connection, and an action advertised by the game. The game still enforces its telemetry passphrase and action permissions. Disable tablet actions under **Connection** for a read-only dashboard.
- OSV flagged the transitive Guava version for CVE-2026-102554. The APK now pins `33.7.2-android`. A second OSV check returned zero known matches across the 29 resolved Maven packages and bundled Three.js version. [Guava advisory](https://github.com/advisories/GHSA-xxph-c9ww-hj94) · [OSV database](https://osv.dev/)
- The native game connection uses the official plaintext gRPC transport. Use it on a trusted private LAN. [RSI Telemetry API](https://developers.robertsspaceindustries.com/sc/sdk/5.0.0/telemetry/)

## Verification and scope

The signed build passed four telemetry projection tests and a browser smoke test with simulated live frames, no external network access, and cockpit and catalog actions. APK signature verification matched the previous beta’s certificate. Live tablet reconnection with saved credentials, in-game action execution, and tablet map rendering still require a device test.

The audit covered the standalone Android build and its dashboard integration. The merged source history includes the upstream Windows backend as compiled bytecode. The APK includes its telemetry schema and excludes the Windows backend itself. This review does not establish how the upstream Windows backend behaves.

## Social update in Android build 11

The Android dashboard can use Spooner’s party service at `https://party.citizenspooner.com` for Social requests and images. The app validates the service’s TLS certificate against system trust roots. Discord and Twitch sign-in starts from a user tap and opens the tablet’s browser. The WebView still serves the dashboard and scripts from bundled assets. The existing Social switch controls network participation, and an explicit off setting from 0.1.79 is carried forward.

The upstream Social client sends party presence data such as pilot name, ship, and in-game location when participating in a party. It keeps the Social session in the app’s WebView storage. The telemetry passphrase stays in the separate native connection store.

## Market data and mining sessions in Android build 13

The WebView allows three public HTTPS GET endpoints at `api.uexcorp.uk` for terminals, commodities, and commodity prices. Requests omit credentials and referrers, reject redirects, and time out after 15 seconds. The market integration sends no game telemetry or account identifiers. Android trusts system certificates for this host.

The mining log uses the official mining-mode signal and stores time, vehicle, and location locally. It does not read Windows logs, capture the game screen, or upload sessions.

## Dashboard 0.2.17 in Android build 17

The Android dashboard now includes the 0.2.17 Cargo, Trading, Hangar, Salvage, and Deck pages. Cargo and Trading no longer call the Windows `/api/cargo` or `/api/market` routes. They use the same credential-free UEX HTTPS client as Map Cargo and Shops.

The WebView allowlist adds GET requests for vehicles, categories, star systems, marketplace listings, and category item catalogs. Query strings are limited to `id_category`, `id_item`, and `operation=buy|sell`. Listing photos may load from `https://cdn.uexcorp.space`. A user tap can open `https://uexcorp.space/` or a `/marketplace/` listing in the tablet browser. The package still requests only `INTERNET`, keeps backup disabled, and serves the dashboard from the packaged origin.
