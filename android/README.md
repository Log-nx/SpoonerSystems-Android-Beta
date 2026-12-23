# Spooner Systems standalone Android beta

The APK includes the dashboard, its visual assets, and an Android gRPC client. It connects from the tablet to Star Citizen’s built-in telemetry endpoint. The game supplies telemetry and optional game actions. No Spooner program, relay, Node process, or pairing service runs on Windows. Social features still use Spooner’s existing online party service.

## Install and connect

1. Install `build/SpoonerSystems-Android-Standalone.apk` on a tablet running Android 11 or later. Use a current version of Android System WebView. A previous local Spooner APK signed with the same build key can be updated in place.
2. Put the tablet and gaming PC on the same trusted private network. In Star Citizen, turn on **Game Telemetry** and allow **Local Services Access** from another device. The game must listen on its LAN address for a direct connection. The tablet cannot reach an endpoint bound to `127.0.0.1`.
3. Open Spooner Systems Beta on Android. Enter the gaming PC’s IPv4 address, the game’s telemetry port, and the **in-game telemetry passphrase**. The port defaults to `2942`. Use the game’s actual port if its configuration overrides that value. The app saves the connection with an Android Keystore-protected passphrase and reconnects on launch. If you are updating an older build, enter the passphrase once.
4. Enable **Game Telemetry Actions** in Star Citizen. Tablet controls are enabled on new connections by default. Use **Edit tablet game connection** to change that preference. Cockpit buttons use the game’s native action IDs wherever available. Open **Actions** on the dashboard or **Game actions** under Game Connection to search the full list advertised by the game and run any listed action. Holdable actions also offer a one-second hold. No Windows keybinds are needed.

If the dashboard says **Game unreachable**, check the gaming PC address and the listener in `Game.log`. A firewall rule for the game’s port on the Private profile may be needed if it is listening on the LAN but the tablet still cannot connect. Star Citizen’s telemetry transport is not encrypted. Keep it on a trusted private network. [RSI telemetry setup](https://developers.robertsspaceindustries.com/sc/sdk/5.0.0/telemetry/#enable-the-service)

Rotate the tablet or resize its split-screen window to switch between the cockpit layout and the compact scrolling layout. Swipe the tab bar when it exceeds the available width. Android Back dismisses open menus. At the main dashboard it sends the app to the background. To edit the saved connection, use **Settings → Game and Keys → Game Connection → Edit tablet game connection**. For Social, choose Discord or Twitch in Spooner’s settings and finish sign-in in your browser.

## Build

Use PowerShell 7.2 or later, JDK 17, and Android SDK Platform 36 with Build Tools 36.0.0. The first build downloads Maven dependencies and the pinned Three.js release. The finished APK bundles those components and the dashboard assets.

```powershell
./android/Build.ps1
```

Pass `-SdkRoot` if necessary. The build signs and verifies `android/build/SpoonerSystems-Android-Standalone.apk` with the local test key. Keep the test key for subsequent local updates.

The build copies the dashboard from `app/`, adds the Android assets from `android/web/`, and applies the Android hooks in the build directory. When updating from upstream, run `Build.ps1` to check that the hooks still match the dashboard. Review any reported hook mismatch before packaging the new build.

## Checks

For upstream sync, signed beta builds, and the release approval steps, see the [Android beta release process](RELEASING.md).

Run the telemetry projection tests with Node.js 22 or later. To test tablet scaling, Android Back and game actions with simulated telemetry, run the dashboard check against the `assets/www` directory from the current build. The dashboard check uses headless Microsoft Edge by default. Set `SPOONER_TEST_BROWSER` to use another Chromium executable.

```powershell
node --test android/tests/direct-telemetry.test.mjs
node android/tests/check-standalone.mjs android/build/<build-id>/assets/www
```
