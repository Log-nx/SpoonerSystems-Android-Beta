package com.spoonersystems.androidbeta;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.text.InputType;
import android.text.format.Formatter;
import android.view.View;
import android.view.WindowInsets;
import android.view.inputmethod.InputMethodManager;
import android.webkit.WebMessage;
import android.webkit.WebMessagePort;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.CheckBox;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;
import android.window.OnBackInvokedDispatcher;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Base64;
import java.util.Collections;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public final class StandaloneActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String ORIGIN = "https://" + HOST;
    private static final String PATH = "/app/";
    private static final String HOME = ORIGIN + PATH;
    private static final String SOCIAL_HOST = "party.citizenspooner.com";
    private static final String SOCIAL_ORIGIN = "https://" + SOCIAL_HOST;
    private static final String MARKET_HOST = "api.uexcorp.uk";
    private static final String MARKET_ORIGIN = "https://" + MARKET_HOST;
    private static final String MARKET_CDN_HOST = "cdn.uexcorp.space";
    private static final String MARKET_CDN_ORIGIN = "https://" + MARKET_CDN_HOST;
    private static final String MARKET_SITE_HOST = "uexcorp.space";
    private static final Pattern MARKET_ITEM_QUERY = Pattern.compile("id_category=[1-9][0-9]{0,5}");
    private static final Pattern MARKET_LISTING_QUERY = Pattern.compile("(?:operation=(?:buy|sell)|id_item=[1-9][0-9]{0,8}(?:&operation=(?:buy|sell))?)");
    private static final String PREFS = "direct-game";
    private static final int BACKGROUND = Color.rgb(12, 20, 28);
    private static final Pattern ASSET = Pattern.compile("[A-Za-z0-9_-]+(?:\\.[A-Za-z0-9_-]+)*(?:/[A-Za-z0-9_-]+(?:\\.[A-Za-z0-9_-]+)*)*");
    private static final Pattern INLINE_SCRIPT = Pattern.compile("<script(?: type=\"importmap\")?>([\\s\\S]*?)</script>");
    private static final long UPDATE_INTERVAL_MILLIS = TimeUnit.DAYS.toMillis(1);
    private WebView dashboard;
    private GameConnectionStore connectionStore;
    private AlertDialog connectionDialog;
    private final ExecutorService updateExecutor = Executors.newSingleThreadExecutor();
    private SharedPreferences updatePreferences;
    private AlertDialog updateDialog;
    private BetaUpdateClient.Release availableUpdate;
    private boolean resumed;
    private boolean checkingForUpdate;
    private boolean manualUpdateCheck;
    private WebMessagePort channel;
    private DirectTelemetryClient telemetry;
    private int generation;
    private boolean allowActions;
    private String lastStatus = "connecting";
    private String lastFrame;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        connectionStore = new GameConnectionStore(getSharedPreferences(PREFS, MODE_PRIVATE));
        updatePreferences = getSharedPreferences("android-updates", MODE_PRIVATE);
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::goBack);
        }
        try {
            String saved = connectionStore.loadPassphrase();
            if (saved != null) {
                allowActions = connectionStore.actions();
                openDashboard(connectionStore.host(), connectionStore.port(), saved);
                return;
            }
            showSetup("");
        } catch (GeneralSecurityException | IOException | IllegalArgumentException invalid) {
            showSetup("Enter your game passphrase again to restore the saved connection.");
        }
    }

    @Override protected void onResume() {
        super.onResume();
        resumed = true;
        if (availableUpdate != null) promptForUpdate(false);
        else if (dashboard != null) checkForUpdate(false);
    }

    @Override protected void onPause() {
        resumed = false;
        super.onPause();
    }

    private void checkForUpdate(boolean manual) {
        if (updateDialog != null || !resumed) return;
        long now = System.currentTimeMillis();
        long lastCheck = updatePreferences.getLong("last-check", 0);
        if (!manual && now >= lastCheck && now - lastCheck < UPDATE_INTERVAL_MILLIS) return;
        if (manual && !manualUpdateCheck) {
            manualUpdateCheck = true;
            Toast.makeText(this, "Checking for Android updates…", Toast.LENGTH_SHORT).show();
        }
        if (checkingForUpdate) return;
        checkingForUpdate = true;
        updatePreferences.edit().putLong("last-check", now).apply();
        updateExecutor.execute(() -> {
            try {
                long installed = getPackageManager().getPackageInfo(getPackageName(), 0).getLongVersionCode();
                BetaUpdateClient.Release release = BetaUpdateClient.check(installed);
                runOnUiThread(() -> finishUpdateCheck(release, false));
            } catch (IOException | JSONException | PackageManager.NameNotFoundException failure) {
                runOnUiThread(() -> finishUpdateCheck(null, true));
            }
        });
    }

    private void finishUpdateCheck(BetaUpdateClient.Release release, boolean failed) {
        checkingForUpdate = false;
        boolean manual = manualUpdateCheck;
        manualUpdateCheck = false;
        if (isFinishing() || isDestroyed()) return;
        if (!failed) availableUpdate = release;
        if (release != null) promptForUpdate(manual);
        else if (manual && resumed) {
            String message = failed ? "Couldn’t check GitHub for updates. Try again later."
                    : "You’re on the latest Android beta.";
            Toast.makeText(this, message, Toast.LENGTH_LONG).show();
        }
    }

    private void promptForUpdate(boolean manual) {
        if (!resumed || isFinishing() || updateDialog != null || availableUpdate == null) return;
        if (!manual && connectionDialog != null) return;
        BetaUpdateClient.Release release = availableUpdate;
        availableUpdate = null;
        String size = Formatter.formatShortFileSize(this, release.size);
        updateDialog = new AlertDialog.Builder(this)
                .setTitle("Android update available")
                .setMessage("Spooner Systems " + release.version + " (Android build " + release.versionCode + ") is available.\n\n"
                        + "Download the APK from GitHub in your browser (" + size + "). Open it and tap Update to keep your settings.")
                .setNegativeButton("Later", null)
                .setPositiveButton("Download APK", (dialog, button) -> {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(release.downloadUrl)).addCategory(Intent.CATEGORY_BROWSABLE));
                    } catch (ActivityNotFoundException unavailable) {
                        Toast.makeText(this, "Install a browser to download the update.", Toast.LENGTH_LONG).show();
                    }
                }).create();
        updateDialog.setOnDismissListener(dialog -> updateDialog = null);
        updateDialog.show();
    }

    private void showSetup(String error) {
        boolean editing = dashboard != null;
        if (connectionDialog != null) return;
        ScrollView scroller = new ScrollView(this);
        LinearLayout panel = new LinearLayout(this);
        panel.setOrientation(LinearLayout.VERTICAL);
        int padding = (int) (24 * getResources().getDisplayMetrics().density);
        panel.setPadding(padding, padding, padding, padding);
        scroller.addView(panel);

        TextView heading = new TextView(this);
        heading.setText("Spooner Systems");
        heading.setTextSize(26);
        panel.addView(heading);
        TextView note = new TextView(this);
        note.setText("Connect to Star Citizen on your private network. Use the telemetry address and passphrase from the gaming PC.");
        panel.addView(note);

        EditText host = field(panel, "Gaming PC IPv4 address", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        EditText port = field(panel, "Game telemetry port", InputType.TYPE_CLASS_NUMBER);
        EditText passphrase = field(panel, "Star Citizen telemetry passphrase", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        host.setText(connectionStore.host());
        port.setText(String.valueOf(connectionStore.port()));
        if (editing) passphrase.setHint("New passphrase (leave blank to keep saved passphrase)");
        CheckBox actions = new CheckBox(this);
        actions.setText("Allow supported game controls from this tablet");
        actions.setChecked(connectionStore.actions());
        panel.addView(actions);
        TextView feedback = new TextView(this);
        feedback.setText(error);
        feedback.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        panel.addView(feedback);
        Button connect = new Button(this);
        connect.setText("Connect to Star Citizen");
        connect.setOnClickListener(button -> {
            String address = host.getText().toString().trim();
            String credential = passphrase.getText().toString();
            String portText = port.getText().toString();
            if (!isPrivateIpv4(address) || !portText.matches("[0-9]{1,5}")) {
                feedback.setText("Enter a private IPv4 address and a valid telemetry port.");
                return;
            }
            int gamePort = Integer.parseInt(portText);
            if (credential.isEmpty() && editing && address.equals(connectionStore.host()) && gamePort == connectionStore.port()) {
                try { credential = connectionStore.loadPassphrase(); }
                catch (GeneralSecurityException | IOException ignored) { credential = null; }
            }
            if (gamePort < 1 || gamePort > 65535 || credential == null || !credential.matches("[\\x20-\\x7e]{1,128}")) {
                feedback.setText("Enter a valid telemetry port and the passphrase shown in Star Citizen.");
                return;
            }
            try { connectionStore.save(address, gamePort, actions.isChecked(), credential); }
            catch (GeneralSecurityException | IOException invalid) {
                feedback.setText("Android could not save the connection securely. Try again.");
                return;
            }
            allowActions = actions.isChecked();
            InputMethodManager input = getSystemService(InputMethodManager.class);
            if (input != null) input.hideSoftInputFromWindow(passphrase.getWindowToken(), 0);
            passphrase.setText("");
            if (connectionDialog != null) connectionDialog.dismiss();
            openDashboard(address, gamePort, credential);
        });
        panel.addView(connect);
        Button updates = new Button(this);
        updates.setText("Check for updates");
        updates.setOnClickListener(button -> checkForUpdate(true));
        panel.addView(updates);
        if (editing) {
            connectionDialog = new AlertDialog.Builder(this).setView(scroller).setNegativeButton("Cancel", null).create();
            connectionDialog.setOnDismissListener(dialog -> {
                connectionDialog = null;
                promptForUpdate(false);
            });
            connectionDialog.show();
        } else installContent(scroller);
    }

    private EditText field(LinearLayout parent, String label, int inputType) {
        EditText input = new EditText(this);
        input.setInputType(inputType);
        input.setSingleLine();
        input.setHint(label);
        input.setContentDescription(label);
        parent.addView(input);
        return input;
    }

    private static boolean isPrivateIpv4(String host) {
        String[] octets = host.split("\\.", -1);
        if (octets.length != 4) return false;
        for (String part : octets) {
            if (!part.matches("0|[1-9][0-9]{0,2}") || Integer.parseInt(part) > 255) return false;
        }
        int first = Integer.parseInt(octets[0]);
        int second = Integer.parseInt(octets[1]);
        return first == 10 || first == 192 && second == 168 || first == 172 && second >= 16 && second <= 31;
    }

    private void installContent(View child) {
        LinearLayout shell = new LinearLayout(this);
        shell.setBackgroundColor(BACKGROUND);
        shell.addView(child, new LinearLayout.LayoutParams(-1, -1));
        shell.setOnApplyWindowInsetsListener((target, insets) -> {
            android.graphics.Insets bars = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
            target.setPadding(bars.left, bars.top, bars.right, bars.bottom);
            return insets;
        });
        setContentView(shell);
        shell.requestApplyInsets();
    }

    private void openDashboard(String host, int port, String passphrase) {
        closeDashboard();
        lastStatus = "connecting";
        lastFrame = null;
        final int session = ++generation;
        dashboard = new WebView(this);
        dashboard.setBackgroundColor(BACKGROUND);
        WebSettings settings = dashboard.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setUserAgentString(settings.getUserAgentString() + " SpoonerAndroid/2");
        dashboard.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                if (request.isForMainFrame() && request.hasGesture() && (isSocialSignIn(url) || isMarketListing(url))) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, url).addCategory(Intent.CATEGORY_BROWSABLE));
                    } catch (ActivityNotFoundException unavailable) {
                        Toast.makeText(StandaloneActivity.this, isMarketListing(url)
                                ? "Install a browser to open the UEX listing."
                                : "Install a browser to sign in.", Toast.LENGTH_LONG).show();
                    }
                    return true;
                }
                return !isAppOrigin(url) || !url.getPath().startsWith(PATH);
            }

            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                if (!request.isForMainFrame() && isMarketEndpoint(url) && "GET".equals(request.getMethod())) {
                    return null;
                }
                if (!request.isForMainFrame() && isHttpsHost(url, MARKET_CDN_HOST) && "GET".equals(request.getMethod())
                        && url.getEncodedFragment() == null) {
                    return null;
                }
                if (!request.isForMainFrame() && isHttpsHost(url, SOCIAL_HOST)) {
                    String method = request.getMethod();
                    return "GET".equals(method) || "POST".equals(method) || "OPTIONS".equals(method)
                            ? null : missing(405);
                }
                if (!isAppOrigin(url)) return missing(403);
                if (!"GET".equals(request.getMethod())) return missing(405);
                String path = url.getPath();
                return loadAsset(path.substring(path.startsWith(PATH) ? PATH.length() : 1));
            }

            @Override public void onPageFinished(WebView view, String url) {
                if (view == dashboard && HOME.equals(url)) connectBridge(view, session);
            }
        });
        installContent(dashboard);
        telemetry = new DirectTelemetryClient(this, host, port, passphrase, new DirectTelemetryClient.Listener() {
            @Override public void onFrame(String json) {
                if (session != generation) return;
                lastFrame = json;
                sendFrame(json);
            }

            @Override public void onStatus(String status) {
                if (session != generation) return;
                lastStatus = status;
                if (!"live".equals(status)) lastFrame = null;
                send("status", null, status);
            }
        });
        dashboard.loadUrl(HOME);
        telemetry.start();
        checkForUpdate(false);
    }

    private void connectBridge(WebView view, int session) {
        if (channel != null) channel.close();
        WebMessagePort[] ports = view.createWebMessageChannel();
        channel = ports[0];
        channel.setWebMessageCallback(new WebMessagePort.WebMessageCallback() {
            @Override public void onMessage(WebMessagePort callbackPort, WebMessage message) {
                if (session == generation && callbackPort == channel) receive(message.getData());
            }
        });
        view.postWebMessage(new WebMessage("spooner-direct-v1", new WebMessagePort[]{ports[1]}), Uri.parse(ORIGIN));
        send("status", null, lastStatus);
        if (lastFrame != null) sendFrame(lastFrame);
    }

    private void receive(String message) {
        if (telemetry == null || message == null || message.length() > 1024) return;
        JSONObject request = parseJson(message);
        if (request == null || !(request.opt("id") instanceof Number)) return;
        int id = request.optInt("id", -1);
        if (id < 1) return;
        String kind = request.optString("kind");
        int session = generation;
        DirectTelemetryClient.ResultCallback result = value -> {
            if (session == generation) send("result", id, parseJson(value));
        };
        if ("capabilities".equals(kind)) {
            if (allowActions) telemetry.listActions(result);
            else result.onResult("{\"status\":\"DISABLED\",\"game\":[],\"holdable\":[],\"actions\":[]}");
        } else if ("settings".equals(kind)) {
            result.onResult("{\"ok\":true}");
            showSetup("");
        } else if ("action".equals(kind)) {
            if (allowActions && "live".equals(lastStatus)) {
                Object hold = request.opt("hold");
                if (hold != null && !(hold instanceof Integer) && !(hold instanceof Long)) return;
                long millis = request.optLong("hold", 0L);
                if (millis < 0 || millis > 10000) return;
                telemetry.triggerAction(request.optString("action"), (int) millis, result);
            } else result.onResult("{\"ok\":false,\"status\":\"UNAVAILABLE\"}");
        }
    }

    private void send(String kind, Integer id, Object value) {
        if (channel == null || value == null) return;
        try {
            JSONObject message = new JSONObject().put("kind", kind).put("value", value);
            if (id != null) message.put("id", id);
            postMessage(message.toString());
        } catch (JSONException ignored) {
            // A malformed result cannot be delivered.
        }
    }

    private void sendFrame(String json) {
        if (channel != null) postMessage("{\"kind\":\"frame\",\"value\":" + json + "}");
    }

    private void postMessage(String json) {
        try { channel.postMessage(new WebMessage(json)); }
        catch (IllegalStateException ignored) {
            // The page may close before receiving the next frame.
        }
    }

    private static JSONObject parseJson(String json) {
        try { return new JSONObject(json); }
        catch (JSONException invalid) { return null; }
    }

    private static boolean isAppOrigin(Uri url) {
        return "https".equals(url.getScheme()) && HOST.equals(url.getHost()) && url.getPort() == -1
                && url.getUserInfo() == null && url.getPath() != null && url.getPath().startsWith("/");
    }

    private static boolean isHttpsHost(Uri url, String host) {
        return "https".equals(url.getScheme()) && host.equals(url.getEncodedAuthority());
    }

    private static boolean isMarketEndpoint(Uri url) {
        if (!isHttpsHost(url, MARKET_HOST) || url.getEncodedFragment() != null) return false;
        String path = url.getEncodedPath();
        String query = url.getEncodedQuery();
        if ("/2.0/terminals".equals(path) || "/2.0/commodities".equals(path) || "/2.0/commodities_prices_all".equals(path)
                || "/2.0/vehicles".equals(path) || "/2.0/categories".equals(path) || "/2.0/star_systems".equals(path)
                || "/2.0/marketplace_listings".equals(path)) {
            return query == null || ("/2.0/marketplace_listings".equals(path) && MARKET_LISTING_QUERY.matcher(query).matches());
        }
        return "/2.0/items".equals(path) && query != null && MARKET_ITEM_QUERY.matcher(query).matches();
    }

    private static boolean isMarketListing(Uri url) {
        String path = url.getEncodedPath();
        return isHttpsHost(url, MARKET_SITE_HOST) && path != null
                && (path.equals("/") || path.isEmpty() || path.equals("/marketplace") || path.startsWith("/marketplace/"));
    }

    private static boolean isSocialSignIn(Uri url) {
        String path = url.getEncodedPath();
        if (isHttpsHost(url, SOCIAL_HOST)) return "/auth/go".equals(path);
        if (isHttpsHost(url, "id.twitch.tv")) return "/oauth2/authorize".equals(path);
        return isHttpsHost(url, "discord.com")
                && ("/oauth2/authorize".equals(path) || "/api/oauth2/authorize".equals(path));
    }

    private WebResourceResponse loadAsset(String name) {
        if ("api/models".equals(name)) {
            try {
                JSONArray models = new JSONArray();
                String[] assets = getAssets().list("www/models");
                if (assets != null) for (String file : assets) if (file.endsWith(".glb")) models.put(file.substring(0, file.length() - 4));
                return text("application/json", new JSONObject().put("models", models).toString(), Collections.emptyMap());
            } catch (IOException | JSONException invalid) { return missing(404); }
        }
        if (name.isEmpty()) return loadDocument("index.html");
        if (!ASSET.matcher(name).matches()) return missing(404);
        if (name.equals("index.html")) return loadDocument(name);
        String mime = mime(name);
        if (mime == null) return missing(404);
        try {
            return new WebResourceResponse(mime, mime.startsWith("text/") || mime.equals("application/json") ? "UTF-8" : null,
                    getAssets().open("www/" + name));
        } catch (IOException missing) { return missing(404); }
    }

    private WebResourceResponse loadDocument(String name) {
        try (InputStream stream = getAssets().open("www/" + name)) {
            ByteArrayOutputStream data = new ByteArrayOutputStream();
            byte[] block = new byte[8192];
            for (int size; (size = stream.read(block)) != -1;) data.write(block, 0, size);
            String html = new String(data.toByteArray(), StandardCharsets.UTF_8).replace("\r\n", "\n");
            if ("index.html".equals(name)) {
                html = html.replace("<html ", "<html data-tablet-dashboard data-direct-dashboard " + (allowActions ? "data-game-actions " : ""))
                        .replace("</head>", "<link rel=\"stylesheet\" href=\"tablet-layout.css\">\n</head>");
            }
            Matcher match = INLINE_SCRIPT.matcher(html);
            StringBuilder hashes = new StringBuilder();
            while (match.find()) hashes.append(" 'sha256-").append(Base64.getEncoder().encodeToString(
                    MessageDigest.getInstance("SHA-256").digest(match.group(1).getBytes(StandardCharsets.UTF_8)))).append("'");
            Map<String, String> headers = new HashMap<>();
            headers.put("Content-Security-Policy", "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'" + hashes
                    + "; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: blob: " + SOCIAL_ORIGIN
                    + " " + MARKET_CDN_ORIGIN
                    + "; media-src 'self' blob:; connect-src 'self' " + SOCIAL_ORIGIN + " " + MARKET_ORIGIN
                    + "; worker-src 'self' blob:; frame-ancestors 'none'; form-action 'none'");
            return text("text/html", html, headers);
        } catch (IOException | NoSuchAlgorithmException missing) { return missing(404); }
    }

    private static String mime(String name) {
        if (name.endsWith(".js") || name.endsWith(".mjs")) return "text/javascript";
        if (name.endsWith(".css")) return "text/css";
        if (name.endsWith(".json")) return "application/json";
        if (name.endsWith(".woff2")) return "font/woff2";
        if (name.endsWith(".mp3")) return "audio/mpeg";
        if (name.endsWith(".glb")) return "model/gltf-binary";
        if (name.endsWith(".webp")) return "image/webp";
        if (name.endsWith(".png")) return "image/png";
        return null;
    }

    private static WebResourceResponse text(String mime, String data, Map<String, String> headers) {
        return new WebResourceResponse(mime, "UTF-8", 200, "OK", headers, new ByteArrayInputStream(data.getBytes(StandardCharsets.UTF_8)));
    }

    private static WebResourceResponse missing(int status) {
        String reason = status == 404 ? "Not Found" : status == 403 ? "Forbidden" : "Method Not Allowed";
        return new WebResourceResponse("text/plain", "UTF-8", status, reason,
                Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
    }

    private void closeDashboard() {
        generation++;
        if (telemetry != null) { telemetry.close(); telemetry = null; }
        if (channel != null) { channel.close(); channel = null; }
        if (dashboard != null) {
            android.view.ViewParent parent = dashboard.getParent();
            if (parent instanceof android.view.ViewGroup) ((android.view.ViewGroup) parent).removeView(dashboard);
            dashboard.destroy();
            dashboard = null;
        }
    }

    @Override public void onBackPressed() { goBack(); }

    private void goBack() {
        if (connectionDialog != null) { connectionDialog.dismiss(); return; }
        WebView current = dashboard;
        if (current == null) { moveTaskToBack(true); return; }
        current.evaluateJavascript("Boolean(window.dismissSpoonerDashboardMenu?.())", handled -> {
            if (current != dashboard || "true".equals(handled)) return;
            if (current.canGoBack()) current.goBack();
            else moveTaskToBack(true);
        });
    }

    @Override protected void onDestroy() {
        updateExecutor.shutdownNow();
        if (updateDialog != null) updateDialog.dismiss();
        if (connectionDialog != null) connectionDialog.dismiss();
        closeDashboard();
        super.onDestroy();
    }
}
