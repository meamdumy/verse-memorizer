package app.versememorizer;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.webkit.JsResult;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.util.Calendar;

/**
 * Thin native shell around the HTML app (loaded from assets).
 * Adds: reliable daily alarm-based reminders (exact 7AM-style notifications),
 * a JavaScript bridge for reminder settings, and runtime notification permission.
 */
public class MainActivity extends Activity {

    public static final String CHANNEL = "daily_reminder";
    private static final int NOTIF_REQUEST = 42;
    private static final int ALARM_REQUEST = 11;

    private WebView web;
    private static MainActivity instance;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        createChannel(this);
        if (Build.VERSION.SDK_INT >= 33
                && checkSelfPermission("android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[] { "android.permission.POST_NOTIFICATIONS" }, NOTIF_REQUEST);
        }

        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);          // localStorage persistence
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(true);
        s.setUseWideViewPort(true);
        s.setTextZoom(100);
        web.setWebViewClient(new WebViewClient());
        // Forward JS confirm()/alert() to native dialogs — without this the
        // WebView silently suppresses them and every confirmation flow breaks.
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onJsConfirm(WebView view, String url, String message, final JsResult result) {
                new AlertDialog.Builder(view.getContext())
                        .setMessage(message)
                        .setPositiveButton(android.R.string.ok, (d, w) -> result.confirm())
                        .setNegativeButton(android.R.string.cancel, (d, w) -> result.cancel())
                        .show();
                return true;
            }
            @Override
            public boolean onJsAlert(WebView view, String url, String message, final JsResult result) {
                new AlertDialog.Builder(view.getContext())
                        .setMessage(message)
                        .setPositiveButton(android.R.string.ok, (d, w) -> result.confirm())
                        .show();
                return true;
            }
        });
        web.setWebContentsDebuggingEnabled(true); // allows chrome://inspect / CDP debugging
        web.addJavascriptInterface(new Bridge(this), "AndroidBridge");
        setContentView(web);
        instance = this;
        web.loadUrl("file:///android_asset/index.html");

        // Android 13+ dispatches the system back button here; the deprecated
        // onBackPressed() is not called on newer targets, so register explicitly.
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT,
                    new android.window.OnBackInvokedCallback() {
                        @Override
                        public void onBackInvoked() { handleSystemBack(); }
                    });
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) web.onResume();
        catchUpIfMissed(this);
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (web != null) web.onPause();
    }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        if (web != null) web.destroy();
    }

    /* The page owns the in-app navigation stack; WebView.canGoBack() ignores
       same-document pushState entries, so the page decides: pop one in-app
       screen, or exit the app when there is nothing left. */
    private void handleSystemBack() {
        android.util.Log.d("VMBack", "handleSystemBack");
        if (web == null) { finish(); return; }
        try {
            web.evaluateJavascript(
                    "(function(){try{return window.__vmSystemBack&&window.__vmSystemBack()?'handled':'exit';}catch(e){return 'exit';}})()",
                    new android.webkit.ValueCallback<String>() {
                        @Override
                        public void onReceiveValue(String v) {
                            android.util.Log.d("VMBack", "callback=" + v);
                            if (v == null || v.contains("exit")) finish();
                        }
                    });
        } catch (RuntimeException e) {
            android.util.Log.d("VMBack", "sync throw: " + e);
            finish();
        }
    }

    @Override
    public void onBackPressed() {
        // With enableOnBackInvokedCallback=true the registered
        // OnBackInvokedCallback handles back on API 33+; this path serves
        // older devices. Only one of the two is invoked per press, so this
        // never double-pops.
        handleSystemBack();
    }

    /* ---------------- notification channel ---------------- */

    static void createChannel(Context c) {
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
            NotificationChannel ch = new NotificationChannel(
                    CHANNEL, "Daily reminder", NotificationManager.IMPORTANCE_DEFAULT);
            ch.setDescription("Reminds you to memorize your Bible verses.");
            nm.createNotificationChannel(ch);
        }
    }

    /* ---------------- prefs & helpers ---------------- */

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("vm_reminder", Context.MODE_PRIVATE);
    }

    static boolean enabled(Context c) {
        return prefs(c).getBoolean("reminderOn", true);
    }

    static int hour(Context c) {
        return prefs(c).getInt("reminderHour", 7);
    }

    static int minute(Context c) {
        return prefs(c).getInt("reminderMinute", 0);
    }

    static String today() {
        Calendar cal = Calendar.getInstance();
        return cal.get(Calendar.YEAR) + "-" + (cal.get(Calendar.MONTH) + 1)
                + "-" + cal.get(Calendar.DAY_OF_MONTH);
    }

    static boolean hasNotifPermission(Context c) {
        if (Build.VERSION.SDK_INT < 33) return true;
        return c.checkCallingOrSelfPermission("android.permission.POST_NOTIFICATIONS")
                == PackageManager.PERMISSION_GRANTED;
    }

    /* ---------------- notification ---------------- */

    public static void postNotification(Context c) {
        if (!hasNotifPermission(c)) return;
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);

        Intent open = new Intent(c, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int piFlags = PendingIntent.FLAG_UPDATE_CURRENT
                | (Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0);
        PendingIntent content = PendingIntent.getActivity(c, 7, open, piFlags);

        int iconId = c.getResources().getIdentifier("ic_notification", "drawable", c.getPackageName());
        if (iconId == 0) iconId = c.getApplicationInfo().icon;

        Notification.Builder nb = Build.VERSION.SDK_INT >= 26
                ? new Notification.Builder(c, CHANNEL)
                : new Notification.Builder(c);
        Notification n = nb
                .setSmallIcon(iconId)
                .setContentTitle("Time to memorize!")
                .setContentText("Your daily verses are ready. Tap to open Verse Memorizer.")
                .setAutoCancel(true)
                .setContentIntent(content)
                .build();
        nm.notify(1, n);
        prefs(c).edit().putString("lastNotifiedDate", today()).apply();
    }

    /* ---------------- alarm scheduling ---------------- */

    static PendingIntent alarmIntent(Context c) {
        Intent i = new Intent(c, ReminderReceiver.class);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT
                | (Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0);
        return PendingIntent.getBroadcast(c, ALARM_REQUEST, i, flags);
    }

    /** Schedule the next daily occurrence (replaces any existing alarm). */
    public static void scheduleNext(Context c) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (!enabled(c)) {
            am.cancel(alarmIntent(c));
            return;
        }
        Calendar t = Calendar.getInstance();
        t.set(Calendar.HOUR_OF_DAY, hour(c));
        t.set(Calendar.MINUTE, minute(c));
        t.set(Calendar.SECOND, 0);
        t.set(Calendar.MILLISECOND, 0);
        if (!t.after(Calendar.getInstance())) t.add(Calendar.DAY_OF_MONTH, 1);
        PendingIntent pi = alarmIntent(c);
        try {
            if (Build.VERSION.SDK_INT >= 23) {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, t.getTimeInMillis(), pi);
            } else {
                am.setExact(AlarmManager.RTC_WAKEUP, t.getTimeInMillis(), pi);
            }
        } catch (SecurityException e) {
            // Exact alarms restricted; fall back to a windowed alarm.
            am.set(AlarmManager.RTC_WAKEUP, t.getTimeInMillis(), pi);
        }
    }

    /** If today's reminder time has passed and we haven't notified yet, notify on app open. */
    public static void catchUpIfMissed(Context c) {
        if (!enabled(c)) return;
        Calendar now = Calendar.getInstance();
        int h = now.get(Calendar.HOUR_OF_DAY);
        int m = now.get(Calendar.MINUTE);
        boolean past = h > hour(c) || (h == hour(c) && m >= minute(c));
        if (past && !today().equals(prefs(c).getString("lastNotifiedDate", ""))) {
            postNotification(c);
        }
    }

    /* ---------------- JS bridge ---------------- */

    public static class Bridge {
        private final Context ctx;

        Bridge(Context c) {
            this.ctx = c.getApplicationContext();
        }

        /** Called from the web app on every launch and when settings change. */
        @JavascriptInterface
        public void setReminder(boolean on, int hour, int minute) {
            SharedPreferences p = prefs(ctx);
            p.edit()
                    .putBoolean("reminderOn", on)
                    .putInt("reminderHour", clamp(hour, 0, 23))
                    .putInt("reminderMinute", clamp(minute, 0, 59))
                    .apply();
            scheduleNext(ctx);
        }

        @JavascriptInterface
        public boolean isReminderEnabled() {
            return enabled(ctx);
        }

        @JavascriptInterface
        public int getReminderHour() {
            return hour(ctx);
        }

        @JavascriptInterface
        public int getReminderMinute() {
            return minute(ctx);
        }

        @JavascriptInterface
        public void notifyNow() {
            postNotification(ctx);
        }

        /** Material You: wallpaper-tinted M3 palette for the web UI (JSON). */
        @JavascriptInterface
        public String getDynamicPalette() {
            return MaterialTheme.paletteJson(ctx);
        }

        /** Theme the system bars to match the web app's dark/light theme.
         *  Colors must match the app's CSS variables exactly:
         *  light bg = #f4f1e8, dark bg = #0e1116. */
        @JavascriptInterface
        public void setStatusBarColor(boolean dark) {
            final MainActivity act = instance;
            if (act == null || act.getWindow() == null) return;
            act.runOnUiThread(new Runnable() {
                @Override public void run() {
                    int barColor = dark ? Color.parseColor("#0e1116") : Color.parseColor("#f4f1e8");
                    act.getWindow().setStatusBarColor(barColor);
                    act.getWindow().setNavigationBarColor(barColor);
                    if (Build.VERSION.SDK_INT >= 23) {
                        int flags = act.getWindow().getDecorView().getSystemUiVisibility();
                        if (dark) flags &= ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
                        else flags |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
                        act.getWindow().getDecorView().setSystemUiVisibility(flags);
                    }
                }
            });
        }

        private static int clamp(int v, int lo, int hi) {
            return Math.max(lo, Math.min(hi, v));
        }
    }
}