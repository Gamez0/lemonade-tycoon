package com.gamez0.lemonade;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.webkit.WebView;

import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.util.Collections;

final class BackupDocuments {
    private static final int PICK_BACKUP = 41;
    private static final String JSON_TYPE = "application/json";
    private final Activity activity;
    private JavaScriptReplyProxy pending;
    private byte[] exportBytes;

    BackupDocuments(Activity activity) {
        this.activity = activity;
    }

    void attach(WebView view, String origin) {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return;
        WebViewCompat.addWebMessageListener(view, "androidBackup", Collections.singleton(origin),
                (source, message, sourceOrigin, isMainFrame, reply) -> {
                    if (!isMainFrame) return;
                    if (pending != null) return;
                    try {
                        JSONObject request = new JSONObject(message.getData());
                        Intent intent;
                        switch (request.getString("action")) {
                            case "import":
                                intent = new Intent(Intent.ACTION_OPEN_DOCUMENT).setType("*/*");
                                break;
                            case "export":
                                byte[] bytes = request.getString("raw").getBytes(StandardCharsets.UTF_8);
                                if (bytes.length > BuildConfig.MAX_SAVE_BYTES) {
                                    send(reply, "too-large", null);
                                    return;
                                }
                                exportBytes = bytes;
                                intent = new Intent(Intent.ACTION_CREATE_DOCUMENT).setType(JSON_TYPE)
                                        .putExtra(Intent.EXTRA_TITLE, request.getString("name"));
                                break;
                            default:
                                return;
                        }
                        pending = reply;
                        activity.startActivityForResult(intent.addCategory(Intent.CATEGORY_OPENABLE), PICK_BACKUP);
                    } catch (JSONException | RuntimeException error) {
                        pending = null;
                        exportBytes = null;
                        send(reply, "failed", null);
                    }
                });
    }

    void onActivityResult(int requestCode, int resultCode, Intent result) {
        if (requestCode != PICK_BACKUP || pending == null) return;
        Uri uri = result == null ? null : result.getData();
        if (resultCode != Activity.RESULT_OK || uri == null) {
            complete("cancelled", null);
            return;
        }

        byte[] bytes = exportBytes;
        new Thread(() -> {
            try {
                if (bytes != null) {
                    try (OutputStream stream = activity.getContentResolver().openOutputStream(uri, "wt")) {
                        if (stream == null) throw new IOException("Document unavailable");
                        stream.write(bytes);
                    }
                    activity.runOnUiThread(() -> complete("exported", null));
                } else {
                    String raw = readBackup(uri);
                    activity.runOnUiThread(() -> complete(raw == null ? "too-large" : "imported", raw));
                }
            } catch (IOException | RuntimeException error) {
                activity.runOnUiThread(() -> complete("failed", null));
            }
        }, "backup-documents").start();
    }

    private String readBackup(Uri uri) throws IOException {
        try (InputStream stream = activity.getContentResolver().openInputStream(uri);
             ByteArrayOutputStream bytes = new ByteArrayOutputStream()) {
            if (stream == null) throw new IOException("Document unavailable");
            byte[] buffer = new byte[8192];
            int count;
            while ((count = stream.read(buffer)) != -1) {
                if (bytes.size() + count > BuildConfig.MAX_SAVE_BYTES) return null;
                bytes.write(buffer, 0, count);
            }
            return StandardCharsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(bytes.toByteArray())).toString();
        }
    }

    private void complete(String status, String raw) {
        JavaScriptReplyProxy reply = pending;
        pending = null;
        exportBytes = null;
        if (!activity.isDestroyed()) send(reply, status, raw);
    }

    private static void send(JavaScriptReplyProxy reply, String status, String raw) {
        // Quote the payload independently so arbitrary JSON text remains data.
        reply.postMessage("{\"status\":" + JSONObject.quote(status)
                + ",\"raw\":" + (raw == null ? "null" : JSONObject.quote(raw)) + "}");
    }
}
