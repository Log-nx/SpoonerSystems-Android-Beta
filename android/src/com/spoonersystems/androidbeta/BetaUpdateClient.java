package com.spoonersystems.androidbeta;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import javax.net.ssl.HttpsURLConnection;

final class BetaUpdateClient {
    private static final String REPOSITORY = "Log-nx/SpoonerSystems-Android-Beta";
    private static final String RELEASES = "https://api.github.com/repos/" + REPOSITORY + "/releases?per_page=20";
    private static final String DOWNLOADS = "https://github.com/" + REPOSITORY + "/releases/download/";
    private static final Pattern TAG = Pattern.compile("v([0-9]{1,8}\\.[0-9]{1,8}\\.[0-9]{1,8})-android\\.([1-9][0-9]{0,8})");
    private static final int MAX_RESPONSE_BYTES = 2 * 1024 * 1024;

    static Release check(long installedVersionCode) throws IOException, JSONException {
        HttpsURLConnection connection = (HttpsURLConnection) new URL(RELEASES).openConnection();
        connection.setInstanceFollowRedirects(false);
        connection.setConnectTimeout(6000);
        connection.setReadTimeout(6000);
        connection.setRequestProperty("Accept", "application/vnd.github+json");
        connection.setRequestProperty("X-GitHub-Api-Version", "2026-03-10");
        connection.setRequestProperty("User-Agent", "SpoonerSystems-Android");
        try {
            if (connection.getResponseCode() != 200) throw new IOException("Release check failed.");
            try (InputStream stream = connection.getInputStream()) {
                ByteArrayOutputStream response = new ByteArrayOutputStream();
                byte[] buffer = new byte[8192];
                int count;
                while ((count = stream.read(buffer)) != -1) {
                    if (response.size() + count > MAX_RESPONSE_BYTES) throw new IOException("Release response too large.");
                    response.write(buffer, 0, count);
                }
                return select(new JSONArray(new String(response.toByteArray(), StandardCharsets.UTF_8)), installedVersionCode);
            }
        } finally {
            connection.disconnect();
        }
    }

    static Release select(JSONArray releases, long installedVersionCode) {
        Release newest = null;
        long newestVersionCode = installedVersionCode;
        for (int i = 0; i < releases.length(); i++) {
            JSONObject release = releases.optJSONObject(i);
            if (release == null || !Boolean.FALSE.equals(release.opt("draft")) || release.optString("published_at", "").isEmpty()
                    || release.isNull("published_at")) continue;
            String tag = release.optString("tag_name");
            Matcher match = TAG.matcher(tag);
            if (!match.matches()) continue;
            int code = Integer.parseInt(match.group(2));
            if (code <= newestVersionCode) continue;

            String version = match.group(1);
            String name = "SpoonerSystems-" + version + "-android." + code + "-Beta.apk";
            if ("v0.1.79-android.9".equals(tag)) name = "SpoonerSystems-Android-0.1.79-Beta.apk";
            String download = DOWNLOADS + tag + "/" + name;
            JSONArray assets = release.optJSONArray("assets");
            if (assets == null) continue;
            for (int j = 0; j < assets.length(); j++) {
                JSONObject asset = assets.optJSONObject(j);
                if (asset == null || !name.equals(asset.optString("name")) || !"uploaded".equals(asset.optString("state"))
                        || !download.equals(asset.optString("browser_download_url"))) continue;
                long size = asset.optLong("size", 0);
                if (size <= 0) continue;
                newest = new Release(version, code, download, size);
                newestVersionCode = code;
                break;
            }
        }
        return newest;
    }

    static final class Release {
        final String version;
        final int versionCode;
        final String downloadUrl;
        final long size;

        Release(String version, int versionCode, String downloadUrl, long size) {
            this.version = version;
            this.versionCode = versionCode;
            this.downloadUrl = downloadUrl;
            this.size = size;
        }
    }
}
