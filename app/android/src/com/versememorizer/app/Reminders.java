package com.versememorizer.app;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.Iterator;
import java.util.Locale;
import org.json.JSONObject;

/**
 * Daily reminders that work while the app is closed. The page leaves a plan
 * behind: when to remind, and what's due on each of the coming days. This wakes
 * at that time, says what's waiting, and sets the next alarm. Alarms are lost
 * on restart, updates and clock changes, so those set them again too.
 */
public class Reminders extends BroadcastReceiver {
  static final String DAILY = "com.versememorizer.app.DAILY", EVENING = "com.versememorizer.app.EVENING";
  private static final String CHANNEL = "reminders";

  static SharedPreferences prefs(Context c) { return c.getSharedPreferences("vm", Context.MODE_PRIVATE); }
  private static JSONObject plan(Context c) { try { return new JSONObject(prefs(c).getString("plan", "{}")); } catch (Exception e) { return new JSONObject(); } }

  @Override
  public void onReceive(Context c, Intent i) {
    String what = i.getAction();
    if (DAILY.equals(what) || EVENING.equals(what)) {
      String text = message(plan(c), new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date()));
      if (text != null) show(c, EVENING.equals(what) ? "Still time for your verses" : "Time for your verses", text);
    }
    schedule(c);
  }

  /** What to say today, or null if there's nothing to say. */
  static String message(JSONObject plan, String today) {
    JSONObject days = plan.optJSONObject("days");
    if (!plan.optBoolean("on") || days == null || days.length() == 0 || today.equals(plan.optString("practiced"))) return null;
    if (days.has(today)) return days.optString(today);
    for (Iterator<String> k = days.keys(); k.hasNext();) if (k.next().compareTo(today) > 0) return null; // a day with nothing due
    return "Your verses are right where you left them."; // away longer than the plan reaches
  }

  static void schedule(Context c) {
    JSONObject p = plan(c);
    boolean on = p.optBoolean("on") && p.optJSONObject("days") != null && p.optJSONObject("days").length() > 0;
    set(c, DAILY, on, p.optInt("hour", 7), p.optInt("minute", 0));
    set(c, EVENING, on && p.optBoolean("nudge"), 20, 0);
  }

  private static void set(Context c, String action, boolean on, int hour, int minute) {
    AlarmManager alarms = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
    PendingIntent wake = PendingIntent.getBroadcast(c, action.hashCode(), new Intent(c, Reminders.class).setAction(action), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    if (!on) { alarms.cancel(wake); return; }
    Calendar at = Calendar.getInstance();
    at.set(Calendar.HOUR_OF_DAY, hour);
    at.set(Calendar.MINUTE, minute);
    at.set(Calendar.SECOND, 0);
    at.set(Calendar.MILLISECOND, 0);
    if (at.getTimeInMillis() <= System.currentTimeMillis()) at.add(Calendar.DAY_OF_YEAR, 1);
    if (Build.VERSION.SDK_INT < 31 || alarms.canScheduleExactAlarms()) alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at.getTimeInMillis(), wake);
    else alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at.getTimeInMillis(), wake);
  }

  private static void show(Context c, String title, String text) {
    NotificationManager n = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
    NotificationChannel ch = new NotificationChannel(CHANNEL, "Daily reminders", NotificationManager.IMPORTANCE_DEFAULT);
    ch.setDescription("A nudge when verses are ready to practice");
    n.createNotificationChannel(ch);
    PendingIntent open = PendingIntent.getActivity(c, 1, new Intent(c, MainActivity.class).setAction(Intent.ACTION_VIEW).putExtra("go", "practice").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    n.notify(1, new Notification.Builder(c, CHANNEL).setSmallIcon(R.drawable.ic_notify).setColor(c.getColor(R.color.brand)).setContentTitle(title).setContentText(text)
        .setStyle(new Notification.BigTextStyle().bigText(text)).setContentIntent(open).setAutoCancel(true).setCategory(Notification.CATEGORY_REMINDER)
        .addAction(new Notification.Action.Builder(null, "Practice now", open).build()).build());
  }
}
