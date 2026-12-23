package com.neon.sprintslayer;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ContentValues;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.MediaStore;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayInputStream;
import java.io.IOException;

/** Shows the app's own files (in assets/) in a full-screen web view. */
public class MainActivity extends Activity {
    // Reserved by Google for in-app content, so it can never be a real website.
    private static final String HOST = "appassets.androidplatform.net";
    private static final int PICK = 1;
    private WebView web;
    private ValueCallback<Uri[]> waiting;
    private Uri shot;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        web.setBackgroundColor(0xff0b0707);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setTextZoom(Math.min(s.getTextZoom(), 115)); // very large system text breaks the layout
        web.setOverScrollMode(WebView.OVER_SCROLL_NEVER);
        web.setVerticalScrollBarEnabled(false);
        web.setWebViewClient(new Files());
        web.setWebChromeClient(new Picker());
        setContentView(web);
        web.loadUrl("https://" + HOST + "/index.html");
    }

    private class Files extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
            Uri u = r.getUrl();
            if (!HOST.equals(u.getHost())) return null;
            String path = u.getPath() == null || u.getPath().equals("/") ? "index.html" : u.getPath().substring(1);
            try {
                return new WebResourceResponse(type(path), path.matches(".*\\.(png|woff2)$") ? null : "utf-8", getAssets().open(path));
            } catch (IOException e) {
                return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", null, new ByteArrayInputStream(new byte[0]));
            }
        }

        // Links in notes open in the phone's browser, never inside the app.
        @Override
        public boolean shouldOverrideUrlLoading(WebView v, String url) {
            Uri u = Uri.parse(url);
            if (HOST.equals(u.getHost())) return false;
            if ("https".equals(u.getScheme())) {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, u));
                } catch (ActivityNotFoundException ignored) {
                }
            }
            return true;
        }

        // If Android closes the web view to free memory, start it again instead of crashing.
        public boolean onRenderProcessGone(WebView v, android.webkit.RenderProcessGoneDetail d) {
            recreate();
            return true;
        }
    }

    private static String type(String p) {
        if (p.endsWith(".html")) return "text/html";
        if (p.endsWith(".js")) return "text/javascript";
        if (p.endsWith(".css")) return "text/css";
        if (p.endsWith(".png")) return "image/png";
        if (p.endsWith(".woff2")) return "font/woff2";
        if (p.endsWith(".webmanifest")) return "application/manifest+json";
        return "text/plain";
    }

    /** Proof photos: pick one, or take one with the camera (Android 10 and newer). */
    private class Picker extends WebChromeClient {
        @Override
        public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> done, FileChooserParams p) {
            finishPick(null);
            waiting = done;
            Intent pick = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("image/*");
            Intent all = Intent.createChooser(pick, "Add a photo");
            if (Build.VERSION.SDK_INT >= 29) {
                try {
                    ContentValues c = new ContentValues();
                    c.put(MediaStore.Images.Media.DISPLAY_NAME, "SprintSlayer-" + System.currentTimeMillis() + ".jpg");
                    c.put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg");
                    shot = getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, c);
                    if (shot != null) {
                        Intent cam = new Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT, shot);
                        cam.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        all.putExtra(Intent.EXTRA_INITIAL_INTENTS, new Intent[] {cam});
                    }
                } catch (RuntimeException e) {
                    shot = null;
                }
            }
            try {
                startActivityForResult(all, PICK);
            } catch (ActivityNotFoundException e) {
                finishPick(null);
            }
            return true;
        }
    }

    private void finishPick(Uri u) {
        if (shot != null && !shot.equals(u)) {
            try {
                getContentResolver().delete(shot, null, null); // the camera wasn't used
            } catch (RuntimeException ignored) {
            }
        }
        shot = null;
        if (waiting != null) waiting.onReceiveValue(u == null ? null : new Uri[] {u});
        waiting = null;
    }

    @Override
    protected void onActivityResult(int code, int result, Intent data) {
        if (code != PICK) return;
        Uri u = null;
        if (result == RESULT_OK) u = data != null && data.getData() != null ? data.getData() : shot;
        finishPick(u);
    }

    @Override
    public void onBackPressed() {
        if (web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    @Override
    protected void onPause() {
        super.onPause();
        web.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume(); // the page then loads the newest data
    }

    @Override
    protected void onDestroy() {
        web.destroy();
        super.onDestroy();
    }
}
