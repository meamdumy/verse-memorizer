package com.versememorizer.app;

import android.app.Activity;
import android.graphics.Color;
import android.os.Bundle;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.webkit.WebSettings;

/**
 * Thin offline WebView shell around the single-file app (assets/VerseMemorizer.html).
 * The page keeps all logic; this shell only hosts it, mirrors its theme-color onto
 * the native status bar, and routes hardware-back through the WebView history so the
 * app's popstate navigation (and the exactly-once leave-practice confirm) keeps working.
 */
public class MainActivity extends Activity {
  private WebView web;

  @Override
  public void onCreate(Bundle savedInstanceState) {
    super.onCreate(savedInstanceState);
    WebView.setWebContentsDebuggingEnabled(true); // enables the devtools socket used by tools/apk_check.js
    web = new WebView(this);
    WebSettings s = web.getSettings();
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true);          // the app persists under one localStorage key
    s.setAllowFileAccess(true);
    s.setAllowFileAccessFromFileURLs(true);
    s.setAllowUniversalAccessFromFileURLs(true);
    web.addJavascriptInterface(new Bridge(), "Android");
    web.setBackgroundColor(0xFFF4EFE4);    // parchment, matches light window background
    web.loadUrl("file:///android_asset/VerseMemorizer.html");
    setContentView(web);
  }

  @Override
  public void onBackPressed() {
    if (web != null && web.canGoBack()) { web.goBack(); return; }
    super.onBackPressed();
  }

  @Override
  protected void onPause() { super.onPause(); if (web != null) web.onPause(); }

  @Override
  protected void onResume() { super.onResume(); if (web != null) web.onResume(); }

  @Override
  protected void onDestroy() { if (web != null) web.destroy(); super.onDestroy(); }

  /** Called from the page (see android/bridge.html) with the live theme color. */
  public class Bridge {
    @JavascriptInterface
    public void setStatus(final String hex, final boolean lightIcons) {
      runOnUiThread(new Runnable() {
        public void run() {
          try {
            getWindow().setStatusBarColor(Color.parseColor(hex));
            getWindow().getDecorView().setSystemUiVisibility(
                lightIcons ? View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR : 0);
          } catch (Exception e) { /* keep previous status bar */ }
        }
      });
    }
  }
}