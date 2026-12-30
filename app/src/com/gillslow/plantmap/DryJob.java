package com.gillslow.plantmap;

import android.app.*;
import android.app.job.*;
import android.content.*;
import java.io.*;
import java.net.*;
import java.text.SimpleDateFormat;
import java.util.*;
import org.json.*;

/** Wakes every few hours while alerts are on, but looks only once a day and only in daytime: checks reminders, frost and rain at each property and speaks up if needed. */
public class DryJob extends JobService {
    private static final int JOB = 7;
    private static final String CHANNEL = "dry";
    private volatile boolean stopped;

    static void schedule(Context c, boolean on) {
        JobScheduler s = (JobScheduler) c.getSystemService(Context.JOB_SCHEDULER_SERVICE);
        if (!on) { s.cancel(JOB); return; }
        for (JobInfo j : s.getAllPendingJobs()) if (j.getId() == JOB) return;
        s.schedule(new JobInfo.Builder(JOB, new ComponentName(c, DryJob.class)).setPeriodic(4 * 3600 * 1000L).setPersisted(true).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).build());
    }

    @Override public boolean onStartJob(final JobParameters p) {
        new Thread(new Runnable() { public void run() {
            boolean retry = false;
            LogBook.open(getNoBackupFilesDir());
            try { check(); LogBook.add("daily check done"); } catch (Exception e) { retry = e instanceof IOException; LogBook.add("daily check stopped: " + e.getClass().getSimpleName()); }
            if (!stopped) jobFinished(p, retry);
        }}).start();
        return true;
    }
    @Override public boolean onStopJob(JobParameters p) { stopped = true; return true; }

    private void check() throws IOException, JSONException, java.text.ParseException {
        File f = new File(getFilesDir(), "dry.json");
        if (!f.exists()) return;
        JSONObject plan = new JSONObject(MainActivity.read(new FileInputStream(f)));
        if (!plan.optBoolean("on")) return;
        String today = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date());
        SharedPreferences told = getSharedPreferences("dry", MODE_PRIVATE);
        int hour = Calendar.getInstance().get(Calendar.HOUR_OF_DAY);
        if (hour < 7 || hour > 19 || today.equals(told.getString("looked", ""))) return;
        JSONArray places = plan.getJSONArray("places");
        for (int i = 0; i < places.length() && !stopped; i++) {
            JSONObject place = places.getJSONObject(i);
            String key = place.getString("lat") + "," + place.getString("lon");
            JSONArray tasks = place.optJSONArray("tasks");
            if (tasks != null) {
                List<String> due = new ArrayList<String>(), keys = new ArrayList<String>();
                for (int k = 0; k < tasks.length(); k++) {
                    JSONObject t = tasks.getJSONObject(k);
                    String tk = "task:" + key + ":" + t.getString("text") + ":" + t.getString("due");
                    if (DryCheck.due(t.getString("due"), today, told.getString(tk, ""))) { due.add(t.getString("text")); keys.add(tk); }
                }
                if (!due.isEmpty() && tell(this, 300 + i, place.getString("name"), "To do: " + DryCheck.names(due) + ".")) for (String k : keys) told.edit().putString(k, today).apply();
            }
            double lat = place.getDouble("lat");
            boolean dry = plan.optBoolean("dry", true) && place.getJSONArray("plants").length() > 0 && DryCheck.season(today, lat);
            boolean frost = plan.optBoolean("frost") && DryCheck.frostSeason(today, lat);
            if (!dry && !frost) continue;
            HttpURLConnection h = (HttpURLConnection) new URL("https://api.open-meteo.com/v1/forecast?latitude=" + place.getString("lat") + "&longitude=" + place.getString("lon") + "&daily=precipitation_sum,temperature_2m_min&temperature_unit=fahrenheit&timezone=auto&past_days=60&forecast_days=3").openConnection();
            h.setConnectTimeout(15000);
            h.setReadTimeout(20000);
            String body;
            try { if (h.getResponseCode() != 200) throw new IOException("status"); body = MainActivity.read(h.getInputStream()); } finally { h.disconnect(); }
            JSONObject weather = new JSONObject(body);
            String cold = frost ? DryCheck.frost(place, weather, today, told.getString("frost:" + key, "")) : null;
            if (cold != null && tell(this, 200 + i, place.getString("name"), cold)) told.edit().putString("frost:" + key, today).apply();
            String m = dry ? DryCheck.message(place, weather, today, plan.getInt("limit"), told.getString(key, "")) : null;
            if (m != null && tell(this, 100 + i, place.getString("name"), m)) told.edit().putString(key, today).apply();
        }
        if (!stopped) told.edit().putString("looked", today).apply();
    }

    /** Shows a notification. Channels are newer than the build tools here, so they are reached by name. */
    static boolean tell(Context c, int id, String title, String text) {
        try {
            NotificationManager n = (NotificationManager) c.getSystemService(NOTIFICATION_SERVICE);
            Class<?> ch = Class.forName("android.app.NotificationChannel");
            NotificationManager.class.getMethod("createNotificationChannel", ch).invoke(n, ch.getConstructor(String.class, CharSequence.class, int.class).newInstance(CHANNEL, "Garden alerts", 3));
            Notification.Builder b = Notification.Builder.class.getConstructor(Context.class, String.class).newInstance(c, CHANNEL);
            Intent open = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
            b.setSmallIcon(R.drawable.drop).setContentTitle(title).setContentText(text).setStyle(new Notification.BigTextStyle().bigText(text)).setAutoCancel(true)
             .setContentIntent(PendingIntent.getActivity(c, 0, open, PendingIntent.FLAG_UPDATE_CURRENT | 0x04000000));
            n.notify(id, b.build());
            return true;
        } catch (Exception e) { return false; }
    }
}
