# Spooner Systems standalone Android beta

The APK includes the dashboard, its visual assets, and an Android gRPC client. It connects from the tablet to Star Citizen’s built-in telemetry endpoint. The game supplies telemetry and optional game actions.

## Install and connect

1. Install `build/SpoonerSystems-Android-Standalone.apk` on a tablet running Android 11 or later. Use a current version of Android System WebView. A previous local Spooner APK signed with the same build key can be updated in place.
2. Put the tablet and gaming PC on the same trusted private network. In Star Citizen, turn on **Game Telemetry** and allow **Local Services Access** from another device. The game must listen on its LAN address for a direct connection. The tablet cannot reach an endpoint bound to `127.0.0.1`.
3. Open Spooner Systems Beta on Android. Enter the gaming PC’s IPv4 address, the game’s telemetry port, and the **in-game telemetry passphrase**. The port defaults to `2942`. Use the game’s actual port if its configuration overrides that value. The app saves the connection with an Android Keystore-protected passphrase and reconnects on launch. If you are updating an older build, enter the passphrase once.
4. Enable **Game Telemetry Actions** in Star Citizen. Tablet controls are enabled on new connections by default. Open **Connection** to change that preference. Cockpit buttons use the game’s native action IDs wherever available. Open **Actions** on the dashboard to search the list advertised by the game and run an action. Holdable actions also offer a one-second hold.

If the dashboard says **Game unreachable**, check the gaming PC address and the listener in `Game.log`. A firewall rule for the game’s port on the Private profile may be needed if it is listening on the LAN but the tablet still cannot connect. Star Citizen’s telemetry transport is not encrypted. Keep it on a trusted private network. [RSI telemetry setup](https://developers.robertsspaceindustries.com/sc/sdk/5.0.0/telemetry/#enable-the-service)

Rotate the tablet or resize its split-screen window to fit the cockpit layout to the display. Swipe the tab strip on wide screens and use the page picker on narrow screens. The narrow layout scrolls to keep lower panels reachable. Open **Connection** in the dashboard toolbar to edit the saved endpoint. Android Back dismisses open menus and backgrounds the app from the main dashboard.

**Keybinds** opens the game actions catalog on Android. Edit physical input bindings in Star Citizen. **Contracts** shows the game’s currently tracked contract.

## Android updates

Starting with Android build 16, Spooner checks this fork’s public GitHub releases when you open the dashboard, at most once every 24 hours. To check at any time, select **Check for updates** on the setup screen or under **Connection**. The request only reads release metadata and works independently of the game and Social.

When a newer Android beta is available, choose **Download APK** to open the download in your tablet’s browser. Open the downloaded file and confirm **Update** in Android. The update uses the same signing key as the prior beta so your saved settings carry over. Install the first build with this feature from [the fork’s Releases page](https://github.com/Log-nx/SpoonerSystems-Android-Beta/releases).

## Cargo, trading, shops, and mining

- On **Map → Cargo** and the **Cargo** page, choose **Get Prices** to load the latest community-reported prices and estimate cargo routes. The Cargo page also loads ship hold sizes from UEX. Reports can lag behind the game’s current inventory.
- On **Trading**, choose **Get Listings** to load current UEX player listings. Search looks up matching items and their listings. Photos load from the UEX image host, and **Open on UEX** uses the tablet browser.
- On **Map**, select a location and use **Show Shops** or **Check for Shops**. Prices, listings, and shop locations come directly from UEX over HTTPS. [UEX API](https://uexcorp.space/api/documentation/)
- **Mining → Mining sessions** records the time spent in mining mode, ship, and location when provided by game telemetry. The app keeps the most recent 50 sessions on the tablet. Ore scans, haul quantities, and refinery orders are outside the game telemetry feed. [RSI Telemetry API](https://developers.robertsspaceindustries.com/sc/sdk/5.0.0/api/)

## Social

Open **Settings → Social and Account**, then select **Sign in with Discord** or **Sign in with Twitch**. Finish sign-in in your tablet’s browser and return to Spooner. The **Social** dashboard page provides friends and parties. Social uses Spooner’s online party service directly from the tablet. You can turn it off under **Social and Account**.

## Build

Use PowerShell 7.2 or later, JDK 17, and Android SDK Platform 36 with Build Tools 36.0.0. The first build downloads the Maven dependencies. The dashboard ships with the Three.js files used by the APK.

```powershell
./android/Build.ps1
```

Pass `-SdkRoot` if necessary. The build signs and verifies `android/build/SpoonerSystems-Android-Standalone.apk` with the local test key. Keep the test key for subsequent local updates.

The build copies the dashboard from `app/`, adds the Android assets from `android/web/`, and applies the Android hooks in the build directory. When updating from upstream, run `Build.ps1` to check that the hooks still match the dashboard. Review any reported hook mismatch before packaging the new build.

## Checks

See the [Android beta release process](RELEASING.md) for upstream sync and signed beta builds, and the [security and privacy review](../SECURITY.md) for the standalone app, its market integration, and the original Windows project files in this repository.

Dashboard 0.2.17 adds Cargo, Trading, Hangar, Salvage, and Deck. Cargo and Trading use the tablet’s UEX client. Hangar reads the bundled blueprint catalog. Salvage and Deck use game telemetry. Social Away synchronization stays on the Windows host. Cargo, Shops, and Trading continue to use UEX HTTPS GET requests when Social is off.

Run the telemetry projection tests with Node.js 22 or later. The dashboard check covers 17 pages at four tablet sizes, the page and panel pickers, Android Back, and simulated telemetry, contracts, game actions, Cargo, Trading, and Social. Run it against the `assets/www` directory from the current build. It uses headless Microsoft Edge by default. Set `SPOONER_TEST_BROWSER` to use another Chromium executable.

```powershell
node --test android/tests/direct-telemetry.test.mjs
node android/tests/check-standalone.mjs android/build/<build-id>/assets/www
```
