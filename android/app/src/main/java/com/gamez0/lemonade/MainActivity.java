package com.gamez0.lemonade;

import android.app.Activity;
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

public final class MainActivity extends Activity {
    private static final String GAME_PATH = "/game/";
    private static final String GAME_URL =
            "https://" + WebViewAssetLoader.DEFAULT_DOMAIN + GAME_PATH + "index.html";

    private WebView game;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        if (WebView.getCurrentWebViewPackage() == null) {
            TextView message = new TextView(this);
            int padding = Math.round(24 * getResources().getDisplayMetrics().density);
            message.setGravity(Gravity.CENTER);
            message.setPadding(padding, padding, padding, padding);
            message.setText(R.string.webview_required);
            message.setTextSize(18);
            setContentView(message);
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
        game.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                WebResourceResponse response = assets.shouldInterceptRequest(request.getUrl());
                if (response != null) {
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

    @Override
    protected void onDestroy() {
        if (game != null) {
            ((ViewGroup) game.getParent()).removeView(game);
            game.destroy();
            game = null;
        }
        super.onDestroy();
    }
}
