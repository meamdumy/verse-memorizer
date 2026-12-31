package com.versememorizer.app;

import android.Manifest;
import android.app.Activity;
import android.app.NotificationManager;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.Insets;
import android.graphics.drawable.ColorDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.util.AtomicFile;
import android.view.HapticFeedbackConstants;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.window.OnBackInvokedCallback;
import android.window.OnBackInvokedDispatcher;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

/**
 * Hosts the app (assets/app.html) and gives it what a web page can't have:
 * reminders, the back gesture, speech, haptics, files and the system colors.
 * The page calls these through window.VMHost; answers go back through window.vm… functions.
 */
public class MainActivity extends Activity {
  // The same address as every version since 2.0. Saved progress belongs to it, so it must not change.
  private static final String PAGE = "file:///android_asset/VerseMemorizer.html";
  private static final int ASK_NOTIFY = 1, PICK_FILE = 2, SAVE_FILE = 3;

  private final ExecutorService disk = Executors.newSingleThreadExecutor();
  private FrameLayout root;
  private WebView web;
  private SharedPreferences prefs;
  private int top, bottom, ime;
  private boolean ready, canGoBack, backRegistered;
  private Object backCallback;
  private ValueCallback<Uri[]> picking;
  private String saving, goTo;
  private TextToSpeech voice;
  private boolean voiceReady;

  @Override
  protected void onCreate(Bundle saved) {
    super.onCreate(null);
    prefs = Reminders.prefs(this);
    int ground = prefs.getInt("ground", getColor(R.color.ground)); // last theme used, so nothing flashes at launch

    Window w = getWindow();
    w.setBackgroundDrawable(new ColorDrawable(ground));
    w.setStatusBarColor(Color.TRANSPARENT);
    w.setNavigationBarColor(Color.TRANSPARENT);
    if (Build.VERSION.SDK_INT >= 28) w.getAttributes().layoutInDisplayCutoutMode = Build.VERSION.SDK_INT >= 30 ? WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS : WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
    if (Build.VERSION.SDK_INT >= 29) { w.setNavigationBarContrastEnforced(false); w.setStatusBarContrastEnforced(false); }
    if (Build.VERSION.SDK_INT >= 30) w.setDecorFitsSystemWindows(false);
    else w.getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);

    web = new WebView(this);
    web.setBackgroundColor(ground);
    web.setOverScrollMode(View.OVER_SCROLL_NEVER);
    WebSettings s = web.getSettings();
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true);
    s.setAllowFileAccess(false); // bundled assets still load; the rest of the device's files don't
    WebView.setWebContentsDebuggingEnabled((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0);
    web.addJavascriptInterface(new Bridge(), "VMHost");
    web.setWebViewClient(new WebViewClient() {
      @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return true; } // it never leaves its own page
      @Override public void onPageFinished(WebView v, String url) { ready = true; pushInsets(); follow(); }
    });
    web.setWebChromeClient(new WebChromeClient() {
      @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> result, FileChooserParams params) {
        if (picking != null) picking.onReceiveValue(null);
        picking = result;
        try { startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"), PICK_FILE); }
        catch (Exception e) { picking = null; return false; }
        return true;
      }
    });

    root = new FrameLayout(this);
    root.addView(web);
    root.setOnApplyWindowInsetsListener((v, in) -> {
      float d = getResources().getDisplayMetrics().density;
      if (Build.VERSION.SDK_INT >= 30) {
        Insets bars = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
        top = Math.round(bars.top / d);
        bottom = Math.round(bars.bottom / d);
        ime = Math.round(in.getInsets(WindowInsets.Type.ime()).bottom / d);
      } else {
        top = Math.round(in.getSystemWindowInsetTop() / d);
        int b = Math.round(in.getSystemWindowInsetBottom() / d);
        ime = b > 120 ? b : 0;
        bottom = ime > 0 ? 0 : b;
      }
      pushInsets();
      return in.consumeSystemWindowInsets(); // the page makes the room itself
    });
    setContentView(root);
    goTo = getIntent().getStringExtra("go");
    web.loadUrl(PAGE);
  }

  @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); goTo = i.getStringExtra("go"); follow(); }
  @Override protected void onPause() { super.onPause(); web.onPause(); }
  @Override protected void onResume() { super.onResume(); web.onResume(); js("dispatchEvent(new Event('focus'))"); }
  @Override protected void onDestroy() { if (voice != null) voice.shutdown(); disk.shutdown(); root.removeAllViews(); web.destroy(); super.onDestroy(); }
  @Override public void onConfigurationChanged(Configuration c) { super.onConfigurationChanged(c); js("vmLook()"); root.requestApplyInsets(); }
  @Override public void onBackPressed() { if (canGoBack) js("vmBack()"); else moveTaskToBack(true); }

  private void js(String code) { if (ready) web.evaluateJavascript("try{" + code + "}catch(e){}", null); }
  private void pushInsets() { js("vmInsets(" + top + "," + bottom + "," + ime + ")"); }
  private void follow() { if (ready && goTo != null) { js("vmGo(" + JSONObject.quote(goTo) + ")"); goTo = null; } }

  /** While there's somewhere to go back to inside the app, take the gesture. Otherwise leave it to the system, with its own animation. */
  private void setBack(boolean on) {
    canGoBack = on;
    if (Build.VERSION.SDK_INT < 33 || on == backRegistered) return;
    if (backCallback == null) backCallback = (OnBackInvokedCallback) () -> js("vmBack()");
    if (on) getOnBackInvokedDispatcher().registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, (OnBackInvokedCallback) backCallback);
    else getOnBackInvokedDispatcher().unregisterOnBackInvokedCallback((OnBackInvokedCallback) backCallback);
    backRegistered = on;
  }

  @Override
  protected void onActivityResult(int request, int result, Intent data) {
    Uri uri = result == RESULT_OK && data != null ? data.getData() : null;
    if (request == PICK_FILE && picking != null) { picking.onReceiveValue(uri == null ? null : new Uri[] {uri}); picking = null; }
    if (request == SAVE_FILE && saving != null) {
      final String text = saving;
      saving = null;
      if (uri == null) return;
      disk.execute(() -> {
        boolean ok;
        try (OutputStream out = getContentResolver().openOutputStream(uri, "wt")) { out.write(text.getBytes(StandardCharsets.UTF_8)); ok = true; } catch (Exception e) { ok = false; }
        final boolean done = ok;
        runOnUiThread(() -> js("vmSaved(" + done + ")"));
      });
    }
  }

  @Override
  public void onRequestPermissionsResult(int request, String[] names, int[] results) {
    if (request == ASK_NOTIFY) js("vmPermission(" + JSONObject.quote(notifyState()) + ")");
  }

  private String notifyState() {
    if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED)
      return prefs.getBoolean("asked", false) && !shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS) ? "denied" : "default";
    return ((NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE)).areNotificationsEnabled() ? "granted" : "denied";
  }

  private AtomicFile keptFile() { return new AtomicFile(new File(getFilesDir(), "progress.json")); }

  /** What the page can ask for. Called on a background thread. */
  public class Bridge {
    @JavascriptInterface public String version() { return BuildInfo.VERSION; }
    @JavascriptInterface public void setCanGoBack(boolean on) { runOnUiThread(() -> setBack(on)); }
    @JavascriptInterface public boolean isDark() { return (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES; }

    @JavascriptInterface
    public void setBars(String hex, boolean light) {
      final int color;
      try { color = Color.parseColor(hex); } catch (Exception e) { return; }
      prefs.edit().putInt("ground", color).apply();
      runOnUiThread(() -> {
        web.setBackgroundColor(color);
        getWindow().setBackgroundDrawable(new ColorDrawable(color));
        if (Build.VERSION.SDK_INT >= 30) {
          int both = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
          WindowInsetsController c = getWindow().getInsetsController();
          if (c != null) c.setSystemBarsAppearance(light ? both : 0, both);
        } else {
          View v = getWindow().getDecorView();
          int both = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR, now = v.getSystemUiVisibility();
          v.setSystemUiVisibility(light ? now | both : now & ~both);
        }
      });
    }

    /** The accent color Android takes from the wallpaper, or nothing before Android 12. */
    @JavascriptInterface public String wallpaper() { return Build.VERSION.SDK_INT >= 31 ? String.format("#%06x", getColor(android.R.color.system_accent1_500) & 0xFFFFFF) : ""; }

    @JavascriptInterface public String kept() { try { return new String(keptFile().readFully(), StandardCharsets.UTF_8); } catch (Exception e) { return ""; } }
    @JavascriptInterface
    public void keep(String text) {
      disk.execute(() -> {
        AtomicFile f = keptFile();
        FileOutputStream out = null;
        try { out = f.startWrite(); out.write(text.getBytes(StandardCharsets.UTF_8)); f.finishWrite(out); } catch (Exception e) { if (out != null) f.failWrite(out); }
      });
    }

    @JavascriptInterface public void setReminder(String plan) { prefs.edit().putString("plan", plan).apply(); Reminders.schedule(MainActivity.this); }
    @JavascriptInterface public String notifyState() { return MainActivity.this.notifyState(); }
    @JavascriptInterface
    public void askNotify() {
      runOnUiThread(() -> {
        prefs.edit().putBoolean("asked", true).apply();
        if (Build.VERSION.SDK_INT >= 33) requestPermissions(new String[] {Manifest.permission.POST_NOTIFICATIONS}, ASK_NOTIFY);
        else js("vmPermission(" + JSONObject.quote(MainActivity.this.notifyState()) + ")");
      });
    }
    @JavascriptInterface public void openNotifySettings() { startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName())); }

    @JavascriptInterface
    public void haptic(String kind) {
      int now = Build.VERSION.SDK_INT >= 30 ? ("win".equals(kind) ? HapticFeedbackConstants.CONFIRM : "no".equals(kind) ? HapticFeedbackConstants.REJECT : HapticFeedbackConstants.KEYBOARD_TAP) : HapticFeedbackConstants.KEYBOARD_TAP;
      runOnUiThread(() -> web.performHapticFeedback(now));
    }

    @JavascriptInterface public boolean canSpeak() { return true; }
    @JavascriptInterface public void hush() { runOnUiThread(() -> { if (voice != null) voice.stop(); }); }
    @JavascriptInterface
    public void speak(String text) {
      runOnUiThread(() -> {
        if (voiceReady) { voice.speak(text, TextToSpeech.QUEUE_FLUSH, null, "verse"); return; }
        if (voice != null) voice.shutdown();
        voice = new TextToSpeech(MainActivity.this, status -> runOnUiThread(() -> {
          if (status != TextToSpeech.SUCCESS) { js("vmSpoken(true)"); return; }
          voiceReady = true;
          voice.setLanguage(Locale.US);
          voice.setSpeechRate(0.86f);
          voice.setOnUtteranceProgressListener(new UtteranceProgressListener() {
            @Override public void onStart(String id) {}
            @Override public void onDone(String id) { runOnUiThread(() -> js("vmSpoken()")); }
            @Override public void onError(String id) { onDone(id); }
          });
          voice.speak(text, TextToSpeech.QUEUE_FLUSH, null, "verse");
        }));
      });
    }

    @JavascriptInterface public void copy(String text) { runOnUiThread(() -> ((ClipboardManager) getSystemService(CLIPBOARD_SERVICE)).setPrimaryClip(ClipData.newPlainText("Verse Memorizer", text))); }
    @JavascriptInterface public void share(String text) { startActivity(Intent.createChooser(new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text), null)); }
    @JavascriptInterface
    public void saveFile(String name, String text) {
      runOnUiThread(() -> {
        saving = text;
        try { startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/json").putExtra(Intent.EXTRA_TITLE, name), SAVE_FILE); }
        catch (Exception e) { saving = null; js("vmSaved(false)"); }
      });
    }
  }
}
