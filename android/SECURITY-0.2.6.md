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
