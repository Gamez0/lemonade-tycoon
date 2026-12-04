package com.gamez0.lemonade;

import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.view.Gravity;
import android.view.ViewGroup;
import android.widget.TextView;

import androidx.webkit.WebViewAssetLoader;

import java.util.Collections;

public final class MainActivity extends Activity {
    private static final String GAME_PATH = "/game/";
    private static final String GAME_URL =
            "https://" + WebViewAssetLoader.DEFAULT_DOMAIN + GAME_PATH + "index.html";

    // The app uses crypto.randomUUID() when creating a new company (Chromium 92).
    private static final int MIN_WEBVIEW_MAJOR_VERSION = 92;

    private WebView game;
    private BackupDocuments backups;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        PackageInfo provider = WebView.getCurrentWebViewPackage();
        if (provider == null) {
            showWebViewMessage(R.string.webview_required);
            return;
        }
        if (isOutdatedWebView(provider.versionName)) {
            showWebViewMessage(R.string.webview_update_required);
            return;
        }

        WebViewAssetLoader assets = new WebViewAssetLoader.Builder()
                .addPathHandler(GAME_PATH, new WebViewAssetLoader.AssetsPathHandler(this))
                .build();
        game = new WebView(this);
        game.getSettings().setJavaScriptEnabled(true);
        game.getSettings().setDomStorageEnabled(true);
        game.getSettings().setAllowFileAccess(false);
        game.getSettings().setAllowContentAccess(false);
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);
        backups = new BackupDocuments(this);
        backups.attach(game, "https://" + WebViewAssetLoader.DEFAULT_DOMAIN);
        // Only bundled documents can load, with child frames disabled below.
        game.addJavascriptInterface(new SaveFiles(this), "androidSave");
        game.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                WebResourceResponse response = assets.shouldInterceptRequest(request.getUrl());
                if (response != null) {
                    if ("text/html".equals(response.getMimeType())) {
                        response.setResponseHeaders(Collections.singletonMap(
                                "Content-Security-Policy", "frame-src 'none'; object-src 'none'; base-uri 'none'"));
                    }
                    return response;
                }
                return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", null, null);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                return !"https".equals(url.getScheme())
                        || !WebViewAssetLoader.DEFAULT_DOMAIN.equals(url.getAuthority())
                        || !url.getPath().startsWith(GAME_PATH);
            }
        });
        setContentView(game);
        game.loadUrl(GAME_URL);
    }

    private static boolean isOutdatedWebView(String version) {
        if (version == null) {
            return false;
        }
        try {
            return Integer.parseInt(version.split("[.]", 2)[0]) < MIN_WEBVIEW_MAJOR_VERSION;
        } catch (NumberFormatException ignored) {
            return false;
        }
    }

    private void showWebViewMessage(int text) {
        TextView message = new TextView(this);
        int padding = Math.round(24 * getResources().getDisplayMetrics().density);
        message.setGravity(Gravity.CENTER);
        message.setPadding(padding, padding, padding, padding);
        message.setText(text);
        message.setTextSize(18);
        setContentView(message);
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (backups != null) backups.onActivityResult(requestCode, resultCode, data);
    }

    @Override
    protected void onDestroy() {
        if (game != null) {
            ((ViewGroup) game.getParent()).removeView(game);
            game.removeJavascriptInterface("androidSave");
            game.destroy();
            game = null;
        }
        super.onDestroy();
    }
}
