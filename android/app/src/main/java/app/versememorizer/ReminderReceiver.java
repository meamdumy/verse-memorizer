package app.versememorizer;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Fires at the daily reminder time: posts the notification, then schedules the next day. */
public class ReminderReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        MainActivity.postNotification(context);
        MainActivity.scheduleNext(context);
    }
}