package com.gillslow.plantmap;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.webkit.*;
import java.io.*;
import java.net.HttpURLConnection;
import java.net.URL;
import org.json.JSONObject;

/** Thin shell: shows the app's own pages and handles saving and backup files. */
public class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    /** Lookups go through here because these servers may not let web pages read them directly. Only these three places can be reached. */
    private static final String MARYLAND = "https://mdgeodata.md.gov/imagery/rest/services/";
    private static final String PHOTO_DATES = "https://metadata.maptiles.arcgis.com/arcgis/rest/services/";
    private static final String ELEVATION = "https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage?";
    private static final int EXPORT = 1, IMPORT = 2, CAMERA = 3, PICK = 4, MAX = 20 * 1024 * 1024;
    private WebView web;
    /** Which plant the camera or picker was opened for, and where the camera is saving. */
    private String target;
    private Uri shot;

    @Override public void onCreate(Bundle b) {
        super.onCreate(b);
        startLog();
        if (b != null) { target = b.getString("target"); shot = b.getParcelable("shot"); }
        web = new WebView(this);
        setContentView(web);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setTextZoom(Math.min(s.getTextZoom(), 130));
        s.setUserAgentString(s.getUserAgentString() + " RootRecorder/3.3");
        web.setOverScrollMode(WebView.OVER_SCROLL_NEVER);
        web.addJavascriptInterface(new Bridge(), "Native");
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onConsoleMessage(ConsoleMessage m) {
                if (m.messageLevel() == ConsoleMessage.MessageLevel.ERROR) LogBook.add("page: " + m.message() + " line " + m.lineNumber());
                return true;
            }
        });
        web.setWebViewClient(new WebViewClient() {
            /** The part that draws the map can be shut down by the phone, usually for memory. Start it again instead of closing. */
            public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
                boolean crash = true;
                try { crash = d.didCrash(); } catch (Throwable t) { /* unknown */ }
                LogBook.add(crash ? "CRASH in the map view" : "The phone closed the map view to free memory");
                if (crash) LogBook.crashed();
                ((android.view.ViewGroup) v.getParent()).removeView(v);
                v.destroy();
                if (++restarts <= 2) recreate(); else finish();
                return true;
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                if (!HOST.equals(u.getHost())) return null;
                String p = u.getPath() == null ? "" : u.getPath().replaceFirst("^/", "");
                String q = u.getEncodedQuery() == null ? "" : u.getEncodedQuery();
                if (p.equals("elev")) return lookup(ELEVATION + q, "image/tiff");
                if (p.matches("md/[A-Za-z0-9_/]+")) return lookup(MARYLAND + p.substring(3) + "?" + q, "image/jpeg");
                if (p.matches("meta/[A-Za-z0-9_/]+")) return lookup(PHOTO_DATES + p.substring(5) + "?" + q, "application/json");
                if (p.matches("photo/[a-z0-9]{8,24}_?\\.jpg")) try {
                    return new WebResourceResponse("image/jpeg", null, new FileInputStream(new File(Photos.dir(MainActivity.this), p.substring(6))));
                } catch (IOException e) { p = "missing"; }
                try {
                    return new WebResourceResponse(mime(p), "UTF-8", getAssets().open(p));
                } catch (IOException e) {
                    return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", null, new ByteArrayInputStream(new byte[0]));
                }
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v, String url) {
                if (HOST.equals(Uri.parse(url).getHost())) return false;
                try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url))); } catch (ActivityNotFoundException e) { /* no browser */ }
                return true;
            }
        });
        web.loadUrl("https://" + HOST + "/index.html");
        watch.postDelayed(late, 15000);
    }

    private static int restarts;
    private boolean started;
    private final android.os.Handler watch = new android.os.Handler();
    /** If the page never reports that it is up, there is no menu to reach the report from, so offer it here. */
    private final Runnable late = new Runnable() { public void run() {
        if (started || isFinishing()) return;
        LogBook.add("PROBLEM: the app did not finish starting");
        new android.app.AlertDialog.Builder(MainActivity.this).setTitle("Root Recorder did not start properly")
            .setMessage("Updating \"Android System WebView\" and Chrome in the Play Store often fixes this. You can also send a problem report. It does not include your location, plants or notes.")
            .setPositiveButton("Send report", new android.content.DialogInterface.OnClickListener() { public void onClick(android.content.DialogInterface d, int w) { send(about() + "\n\n" + LogBook.text(), "Root Recorder problem report"); }})
            .setNeutralButton("Try again", new android.content.DialogInterface.OnClickListener() { public void onClick(android.content.DialogInterface d, int w) { recreate(); }})
            .setNegativeButton("Wait", null).show();
    }};

    private void startLog() {
        LogBook.open(getNoBackupFilesDir());
        LogBook.add("---- opened. " + about());
        final Thread.UncaughtExceptionHandler was = Thread.getDefaultUncaughtExceptionHandler();
        if (was instanceof Catcher) return;
        Thread.setDefaultUncaughtExceptionHandler(new Catcher(was));
    }
    private static final class Catcher implements Thread.UncaughtExceptionHandler {
        private final Thread.UncaughtExceptionHandler next;
        Catcher(Thread.UncaughtExceptionHandler n) { next = n; }
        @Override public void uncaughtException(Thread t, Throwable e) {
            try { LogBook.add("CRASH", e); LogBook.crashed(); } finally { if (next != null) next.uncaughtException(t, e); }
        }
    }
    /** App version and the kind of phone. */
    private String about() {
        String app = "?", view = "unknown";
        try { app = getPackageManager().getPackageInfo(getPackageName(), 0).versionName; } catch (Exception e) { /* cannot happen */ }
        try { android.content.pm.PackageInfo p = (android.content.pm.PackageInfo) WebView.class.getMethod("getCurrentWebViewPackage").invoke(null); if (p != null) view = p.packageName + " " + p.versionName; } catch (Throwable e) { /* older phone */ }
        android.util.DisplayMetrics m = getResources().getDisplayMetrics();
        android.app.ActivityManager.MemoryInfo mem = new android.app.ActivityManager.MemoryInfo();
        ((android.app.ActivityManager) getSystemService(ACTIVITY_SERVICE)).getMemoryInfo(mem);
        return "Root Recorder " + app + ", " + Build.MANUFACTURER + " " + Build.MODEL + ", Android " + Build.VERSION.RELEASE + ", screen " + Math.round(m.widthPixels / m.density) + " by " + Math.round(m.heightPixels / m.density) + ", text size " + getResources().getConfiguration().fontScale + ", memory " + mem.totalMem / 1048576 + " MB, browser engine " + view;
    }
    private void send(String t, String subject) {
        try { startActivity(Intent.createChooser(new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_SUBJECT, subject).putExtra(Intent.EXTRA_TEXT, t), "Send")); }
        catch (Exception e) { LogBook.add("send menu", e); js("onToast", "The send menu could not be opened. Use Copy instead."); }
    }
    @Override protected void onResume() { super.onResume(); LogBook.add("on screen"); }
    @Override protected void onPause() { super.onPause(); LogBook.add("left the screen"); }
    @Override protected void onDestroy() { watch.removeCallbacks(late); super.onDestroy(); }

    private static WebResourceResponse lookup(String address, String type) {
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL(address).openConnection();
            c.setConnectTimeout(15000);
            c.setReadTimeout(40000);
            c.setRequestProperty("User-Agent", "RootRecorder/3.3");
            if (c.getResponseCode() != 200) throw new IOException("status " + c.getResponseCode());
            InputStream in = c.getInputStream();
            try {
                ByteArrayOutputStream o = new ByteArrayOutputStream();
                byte[] buf = new byte[16384];
                int n;
                while ((n = in.read(buf)) > 0) { o.write(buf, 0, n); if (o.size() > MAX) throw new IOException("too big"); }
                return new WebResourceResponse(type, null, new ByteArrayInputStream(o.toByteArray()));
            } finally { in.close(); }
        } catch (IOException e) {
            LogBook.add("lookup failed: " + Uri.parse(address).getHost() + ", " + e.getClass().getSimpleName() + (String.valueOf(e.getMessage()).startsWith("status") ? " " + e.getMessage() : ""));
            return new WebResourceResponse("text/plain", "UTF-8", 502, "Unavailable", null, new ByteArrayInputStream(new byte[0]));
        } finally { if (c != null) c.disconnect(); }
    }

    private static String mime(String p) {
        return p.endsWith(".html") ? "text/html" : p.endsWith(".js") ? "text/javascript" : p.endsWith(".css") ? "text/css" : "application/octet-stream";
    }

    @Override protected void onSaveInstanceState(Bundle b) { super.onSaveInstanceState(b); b.putString("target", target); b.putParcelable("shot", shot); }

    private static final String NOTIFY = "android.permission.POST_NOTIFICATIONS";
    private boolean mayNotify() { return Build.VERSION.SDK_INT < 33 || checkSelfPermission(NOTIFY) == PackageManager.PERMISSION_GRANTED; }
    @Override public void onRequestPermissionsResult(int code, String[] p, int[] r) { if (code == 5) js("onNotify", mayNotify() ? "yes" : "no"); }

    @Override public void onBackPressed() {
        web.evaluateJavascript("window.onBack?window.onBack():false", new ValueCallback<String>() {
            @Override public void onReceiveValue(String v) { if (!"true".equals(v)) finish(); }
        });
    }

    private void js(final String fn, final String arg) {
        runOnUiThread(new Runnable() { public void run() { web.evaluateJavascript("window." + fn + "&&window." + fn + "(" + JSONObject.quote(arg) + ")", null); }});
    }

    static String read(InputStream in) throws IOException {
        try {
            ByteArrayOutputStream o = new ByteArrayOutputStream();
            byte[] buf = new byte[16384];
            int n;
            while ((n = in.read(buf)) > 0) { o.write(buf, 0, n); if (o.size() > MAX) throw new IOException("too big"); }
            return o.toString("UTF-8");
        } finally { in.close(); }
    }

    private File outgoing() { return new File(getCacheDir(), "outgoing.json"); }

    @Override protected void onActivityResult(final int code, int result, Intent data) {
        final Uri taken = shot;
        if (code == CAMERA) {
            shot = null;
            if (taken == null) return;
            if (result != RESULT_OK) { try { getContentResolver().delete(taken, null, null); } catch (Exception e) { /* already gone */ } return; }
            addPhotos(java.util.Collections.singletonList(taken));
            return;
        }
        if (result != RESULT_OK || data == null) return;
        if (code == PICK) {
            java.util.List<Uri> all = new java.util.ArrayList<Uri>();
            if (data.getClipData() != null) for (int i = 0; i < Math.min(20, data.getClipData().getItemCount()); i++) all.add(data.getClipData().getItemAt(i).getUri());
            else if (data.getData() != null) all.add(data.getData());
            addPhotos(all);
            return;
        }
        final Uri file = data.getData();
        if (file == null) return;
        new Thread(new Runnable() { public void run() {
            try {
                if (code == EXPORT) {
                    OutputStream o = getContentResolver().openOutputStream(file);
                    try { Backup.write(o, Backup.text(new FileInputStream(outgoing())), Photos.dir(MainActivity.this)); } finally { o.close(); }
                    outgoing().delete();
                    js("onToast", "Saved");
                } else if (code == IMPORT) {
                    InputStream in = getContentResolver().openInputStream(file);
                    try { js("onImport", Backup.read(in, Photos.dir(MainActivity.this))); } finally { in.close(); }
                }
            } catch (Exception e) {
                LogBook.add(code == EXPORT ? "saving a file" : "opening a file", e);
                js("onToast", code == EXPORT ? "The backup was not saved. Try again." : "That file could not be opened.");
            }
        }}).start();
    }

    private void addPhotos(final java.util.List<Uri> all) {
        final String who = target;
        if (who == null || all.isEmpty()) return;
        js("onToast", all.size() > 1 ? "Adding " + all.size() + " photos\u2026" : "Adding the photo\u2026");
        new Thread(new Runnable() { public void run() {
            int bad = 0;
            for (Uri u : all) try { Photos.wait(MainActivity.this, Photos.add(MainActivity.this, u, who.contains("\"own\"") ? Photos.GROUND : Photos.PLANT).put("target", who)); } catch (Exception e) { LogBook.add("adding a photo", e); bad++; }
            js("onPhotos", bad == 0 ? "" : bad == 1 ? "One photo could not be added." : bad + " photos could not be added.");
        }}).start();
    }

    class Bridge {
        private File f(String n) { return new File(getFilesDir(), n); }
        @JavascriptInterface public synchronized boolean save(String t) {
            File tmp = f("map.tmp"), cur = f("map.json"), bak = f("map.bak");
            try {
                FileOutputStream o = new FileOutputStream(tmp);
                try { o.write(t.getBytes("UTF-8")); o.getFD().sync(); } finally { o.close(); }
                if (cur.exists()) cur.renameTo(bak);
                return tmp.renameTo(cur);
            } catch (IOException e) { return false; }
        }
        private String get(String n) { try { return f(n).exists() ? read(new FileInputStream(f(n))) : ""; } catch (IOException e) { return ""; } }
        @JavascriptInterface public synchronized String load() { return get("map.json"); }
        @JavascriptInterface public synchronized String loadBackup() { return get("map.bak"); }
        /** Saves what the daily check needs and turns it on or off. */
        @JavascriptInterface public synchronized boolean dryPlan(String t, boolean on) {
            try {
                FileOutputStream o = new FileOutputStream(f("dry.json"));
                try { o.write(t.getBytes("UTF-8")); } finally { o.close(); }
                DryJob.schedule(MainActivity.this, on);
                return true;
            } catch (Exception e) { return false; }
        }
        @JavascriptInterface public boolean canNotify() { return mayNotify(); }
        @JavascriptInterface public void askNotify() {
            runOnUiThread(new Runnable() { public void run() {
                if (mayNotify()) js("onNotify", "yes"); else requestPermissions(new String[] { NOTIFY }, 5);
            }});
        }
        @JavascriptInterface public boolean testNotify() { return mayNotify() && DryJob.tell(MainActivity.this, 99, "Root Recorder", "Alerts will look like this."); }
        @JavascriptInterface public void googleMaps(final double lat, final double lon) {
            runOnUiThread(new Runnable() { public void run() {
                try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("https://www.google.com/maps/@?api=1&map_action=map&center=" + lat + "%2C" + lon + "&zoom=21&basemap=satellite"))); } catch (ActivityNotFoundException e) { js("onToast", "Google Maps could not be opened."); }
            }});
        }
        @JavascriptInterface public void log(String t) { LogBook.add(t); }
        @JavascriptInterface public String logText() { return about() + "\n\n" + LogBook.text(); }
        /** The page is up. True if the app crashed last time. */
        @JavascriptInterface public boolean started() { started = true; LogBook.add("started"); return LogBook.wasCrash(); }
        @JavascriptInterface public void shareText(final String t) {
            runOnUiThread(new Runnable() { public void run() {
                send(t, t.startsWith("Root Recorder problem report") ? "Root Recorder problem report" : "Plant list");
            }});
        }
        @JavascriptInterface public void copyText(final String t) {
            runOnUiThread(new Runnable() { public void run() {
                ((android.content.ClipboardManager) getSystemService(CLIPBOARD_SERVICE)).setPrimaryClip(android.content.ClipData.newPlainText("Root Recorder", t));
            }});
        }
        /** Reads the clipboard only when the Paste button is pressed. */
        @JavascriptInterface public void pasteText() {
            runOnUiThread(new Runnable() { public void run() {
                String t = "";
                try {
                    android.content.ClipData c = ((android.content.ClipboardManager) getSystemService(CLIPBOARD_SERVICE)).getPrimaryClip();
                    if (c != null && c.getItemCount() > 0) t = String.valueOf(c.getItemAt(0).coerceToText(MainActivity.this));
                } catch (Exception e) { /* nothing to paste */ }
                js("onPaste", t.length() > 2000000 ? "" : t);
            }});
        }
        /** Builds one property's file and opens the phone's send menu. */
        @JavascriptInterface public void shareFile(final String t, String name) {
            final String n = name.matches("[A-Za-z0-9_-]{1,60}") ? name : "property";
            js("onToast", "Getting it ready\u2026");
            new Thread(new Runnable() { public void run() {
                try {
                    File d = ShareProvider.dir(MainActivity.this), f = new File(d, n + ".zip");
                    File[] old = d.listFiles();
                    if (old != null) for (File x : old) x.delete();
                    OutputStream o = new FileOutputStream(f);
                    try { Backup.write(o, t, Photos.dir(MainActivity.this)); } finally { o.close(); }
                    final Uri u = Uri.parse("content://" + ShareProvider.AUTHORITY + "/" + f.getName());
                    runOnUiThread(new Runnable() { public void run() {
                        Intent i = new Intent(Intent.ACTION_SEND).setType("application/zip").putExtra(Intent.EXTRA_STREAM, u).putExtra(Intent.EXTRA_SUBJECT, "Root Recorder: " + n).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        i.setClipData(android.content.ClipData.newRawUri("", u));
                        try { startActivity(Intent.createChooser(i, "Send this property").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)); } catch (Exception e) { js("onToast", "The send menu could not be opened. Use Save to phone instead."); }
                    }});
                } catch (Exception e) { js("onToast", "That did not work. Check that your phone has free space."); }
            }}).start();
        }
        @JavascriptInterface public void exportFile(final String t) { exportAs(t, "root-recorder-backup"); }
        @JavascriptInterface public void exportAs(final String t, final String name) {
            runOnUiThread(new Runnable() { public void run() {
                try {
                    FileOutputStream o = new FileOutputStream(outgoing());
                    try { o.write(t.getBytes("UTF-8")); } finally { o.close(); }
                } catch (IOException e) { js("onToast", "The backup was not saved. Check that your phone has free space."); return; }
                Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/zip").putExtra(Intent.EXTRA_TITLE, name + ".zip");
                try { startActivityForResult(i, EXPORT); } catch (ActivityNotFoundException e) { js("onToast", "No file app found on this phone."); }
            }});
        }
        /** The camera saves to the phone's own gallery first, which older phones only allow with an extra permission. */
        @JavascriptInterface public boolean hasCamera() { return Build.VERSION.SDK_INT >= 29 && getPackageManager().hasSystemFeature(PackageManager.FEATURE_CAMERA_ANY); }
        @JavascriptInterface public void takePhoto(final String who) {
            runOnUiThread(new Runnable() { public void run() {
                android.content.ContentValues v = new android.content.ContentValues();
                v.put("_display_name", "root-recorder-" + System.currentTimeMillis() + ".jpg");
                v.put("mime_type", "image/jpeg");
                v.put("relative_path", "Pictures/Root Recorder");
                try {
                    shot = getContentResolver().insert(android.provider.MediaStore.Images.Media.EXTERNAL_CONTENT_URI, v);
                    target = who;
                    startActivityForResult(new Intent(android.provider.MediaStore.ACTION_IMAGE_CAPTURE).putExtra(android.provider.MediaStore.EXTRA_OUTPUT, shot).addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION), CAMERA);
                } catch (Exception e) {
                    if (shot != null) getContentResolver().delete(shot, null, null);
                    shot = null;
                    js("onToast", "The camera could not be opened. Choose a photo from your phone instead.");
                }
            }});
        }
        @JavascriptInterface public void pickPhotos(final String who) {
            runOnUiThread(new Runnable() { public void run() {
                target = who;
                Intent i = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("image/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE, !who.contains("\"own\""));
                try { startActivityForResult(i, PICK); } catch (ActivityNotFoundException e) { js("onToast", "No photo app found on this phone."); }
            }});
        }
        @JavascriptInterface public String newPhotos() { return Photos.waitingList(MainActivity.this); }
        @JavascriptInterface public void filedPhotos(int n) { try { Photos.filed(MainActivity.this, n); } catch (Exception e) { /* they will be offered again */ } }
        @JavascriptInterface public void keepPhotos(String used) { Backup.tidy(Photos.dir(MainActivity.this), used + Photos.waitingList(MainActivity.this), System.currentTimeMillis()); }
        @JavascriptInterface public void importFile() {
            runOnUiThread(new Runnable() { public void run() {
                Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
                try { startActivityForResult(i, IMPORT); } catch (ActivityNotFoundException e) { js("onToast", "No file app found on this phone."); }
            }});
        }
    }
}
