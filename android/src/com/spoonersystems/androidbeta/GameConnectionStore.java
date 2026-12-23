package com.spoonersystems.androidbeta;

import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyStore;
import java.util.Base64;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

final class GameConnectionStore {
    private static final String STORE = "AndroidKeyStore";
    private static final String KEY = "spooner.direct.telemetry.v1";
    private static final String SECRET = "telemetry-secret-v1";
    private final SharedPreferences prefs;

    GameConnectionStore(SharedPreferences prefs) { this.prefs = prefs; }

    String host() { return prefs.getString("host", ""); }
    int port() { return prefs.getInt("port", 2942); }
    boolean actions() { return prefs.getBoolean("actions", true); }

    String loadPassphrase() throws GeneralSecurityException, IOException {
        String value = prefs.getString(SECRET, null);
        if (value == null) return null;
        String[] parts = value.split(":", -1);
        if (parts.length != 2) throw new GeneralSecurityException("Invalid saved credential");
        try {
            Base64.Decoder decoder = Base64.getDecoder();
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, key(false), new GCMParameterSpec(128, decoder.decode(parts[0])));
            cipher.updateAAD(endpoint(host(), port()));
            return new String(cipher.doFinal(decoder.decode(parts[1])), StandardCharsets.UTF_8);
        } catch (IllegalArgumentException invalid) {
            throw new GeneralSecurityException("Invalid saved credential", invalid);
        }
    }

    void save(String host, int port, boolean actions, String passphrase) throws GeneralSecurityException, IOException {
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, key(true));
        cipher.updateAAD(endpoint(host, port));
        Base64.Encoder encoder = Base64.getEncoder();
        String encrypted = encoder.encodeToString(cipher.getIV()) + ":"
                + encoder.encodeToString(cipher.doFinal(passphrase.getBytes(StandardCharsets.UTF_8)));
        if (!prefs.edit().putString("host", host).putInt("port", port).putBoolean("actions", actions)
                .putString(SECRET, encrypted).commit()) throw new IOException("Could not save the game connection");
    }

    private static byte[] endpoint(String host, int port) {
        return (host + ":" + port).getBytes(StandardCharsets.UTF_8);
    }

    private static SecretKey key(boolean create) throws GeneralSecurityException, IOException {
        KeyStore store = KeyStore.getInstance(STORE);
        store.load(null);
        SecretKey existing = (SecretKey) store.getKey(KEY, null);
        if (existing != null) return existing;
        if (!create) throw new GeneralSecurityException("Saved credential key unavailable");
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, STORE);
        generator.init(new KeyGenParameterSpec.Builder(KEY, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
        return generator.generateKey();
    }
}
