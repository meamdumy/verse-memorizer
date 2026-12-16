package app.versememorizer;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * AlarmManager exact alarms are cleared when the device restarts, so the daily
 * reminder is re-armed here after every boot (when the user has it enabled).
 */
public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (Intent.ACTION_BOOT_COMPLETED.equals(intent.getAction())
                && MainActivity.enabled(context)) {
            MainActivity.scheduleNext(context);
        }
    }
}