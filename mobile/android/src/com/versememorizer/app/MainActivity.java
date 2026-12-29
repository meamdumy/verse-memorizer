package com.versememorizer.app;

import android.app.Activity;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.WebSettings;
import android.window.OnBackInvokedCallback;
import android.window.OnBackInvokedDispatcher;

/**
 * Thin offline WebView shell around the single-file app (assets/VerseMemorizer.html).
 * The page keeps all logic; this shell only hosts it, runs the window edge-to-edge
 * so the app paints behind the system bars (the page consumes the shell-computed
 * safe-area insets as --sat/--sab, since WebView's own env() reports 0), keeps both
 * bars transparent, reports the keyboard height as --ime so the page lifts its
 * chrome above the keys without the shell ever resizing the window, picks
 * status-bar icon brightness from the live theme color via the bridge, and routes
 * hardware/gesture back through WebView history (with the predictive-back API
 * opted in on API 33+) so the app's popstate navigation — and the exactly-once
 * leave-practice confirm — keeps working.
 */
public class MainActivity extends Activity {
  private WebView web;
  private volatile int pendingTop = -1;    // last safe-area insets, CSS px
  private volatile int pendingBottom = -1;
  private volatile int pendingIme = -1;    // IME height, CSS px (0 when hidden)

  @Override
  public void onCreate(Bundle savedInstanceState) {
    super.onCreate(savedInstanceState);
    WebView.setWebContentsDebuggingEnabled(true); // enables the devtools socket used by tools/apk_check.js
    // Edge-to-edge: the app canvas fills the whole screen — no letterbox bands
    // above (status bar) and below (gesture/nav bar). Both bars are transparent
    // and the page paints its own background behind them; it consumes the
    // shell-pushed safe-area insets (--sat/--sab, below) so no content hides
    // under the bars, and the bridge only chooses status-bar icon brightness
    // from the live theme color.
    if (Build.VERSION.SDK_INT >= 30) {
      getWindow().setDecorFitsSystemWindows(false);
    } else {
      getWindow().getDecorView().setSystemUiVisibility(
          View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
              | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN);
    }
    getWindow().setStatusBarColor(Color.TRANSPARENT);
    getWindow().setNavigationBarColor(Color.TRANSPARENT);
    web = new WebView(this);
    WebSettings s = web.getSettings();
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true);          // the app persists under one localStorage key
    s.setAllowFileAccess(true);
    s.setAllowFileAccessFromFileURLs(true);
    s.setAllowUniversalAccessFromFileURLs(true);
    web.addJavascriptInterface(new Bridge(), "Android");
    // Safe-area insets: WebView's env(safe-area-inset-*) reports 0 on device,
    // so the shell converts real system-bar insets to CSS px and pushes them
    // into the page's --sat/--sab custom properties (see android/bridge.html).
    web.setWebViewClient(new WebViewClient() {
      @Override
      public void onPageFinished(WebView view, String url) {
        pushInsets(); // the page's __vmInsets may only exist now
      }
    });
    if (Build.VERSION.SDK_INT >= 23) {
      web.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
        @Override
        public WindowInsets onApplyWindowInsets(View v, WindowInsets insets) {
          int top, bottom, imeBottom = 0;
          if (Build.VERSION.SDK_INT >= 30) {
            android.graphics.Insets bars = insets.getInsets(WindowInsets.Type.systemBars());
            top = bars.top;
            imeBottom = insets.getInsets(WindowInsets.Type.ime()).bottom;
            // While the keyboard covers the gesture area the bottom bar sits on
            // the keyboard, so it owes no bottom inset of its own.
            bottom = imeBottom > 0 ? 0 : bars.bottom;
            // No window resize here: resizing the window reallocates the
            // render surface, which is exactly what a software-rendered guest
            // hates. The IME height travels as --ime instead and the page
            // lifts its own chrome + focused field above the keys.
          } else {
            top = insets.getSystemWindowInsetTop();
            bottom = insets.getSystemWindowInsetBottom();
          }
          float d = v.getResources().getDisplayMetrics().density;
          pendingTop = Math.round(top / d);
          pendingBottom = Math.round(bottom / d);
          pendingIme = Math.round(imeBottom / d);
          pushInsets();
          return insets;
        }
      });
    }
    web.setBackgroundColor(0xFFF2ECE1);    // matches the light theme background (--bg)
    // Predictive back (API 33+): the manifest opts the window in, and the
    // system callback routes through the same WebView-history logic as the
    // legacy back button, so the system can play its predictive back motion
    // while the page's own directional slides carry the in-app transition.
    if (Build.VERSION.SDK_INT >= 33) {
      getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
          OnBackInvokedDispatcher.PRIORITY_DEFAULT,
          new OnBackInvokedCallback() {
            @Override
            public void onBackInvoked() {
              if (web != null && web.canGoBack()) { web.goBack(); return; }
              finish();
            }
          });
    }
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

  /** Push the latest insets (CSS px) to the page's --sat/--sab/--ime. */
  private void pushInsets() {
    if (web == null || pendingTop < 0 || pendingIme < 0) return;
    web.evaluateJavascript(
        "(window.__vmInsets || function () {})(" + pendingTop + "," + pendingBottom + "," + pendingIme + ")", null);
  }

  /**
   * Called from the page (android/bridge.html) with the live theme color and a
   * luminance-chosen icon brightness. The bar itself stays transparent — the
   * edge-to-edge canvas paints behind it — so only the icon flag moves. (The
   * hex travels along so the payload stays self-describing.)
   */
  public class Bridge {
    /** The page reached the navigation root and back now means "leave". */
    @JavascriptInterface
    public void exitApp() {
      runOnUiThread(new Runnable() {
        public void run() { finish(); }
      });
    }

    @JavascriptInterface
    public void setStatus(final String hex, final boolean lightIcons) {
      runOnUiThread(new Runnable() {
        public void run() {
          try {
            getWindow().setStatusBarColor(Color.TRANSPARENT);
            getWindow().getDecorView().setSystemUiVisibility(
                lightIcons ? View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR : 0);
          } catch (Exception e) { /* keep previous icons */ }
        }
      });
    }
  }
}