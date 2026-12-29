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
    private static final int EXPORT = 1, IMPORT = 2, MAX = 20 * 1024 * 1024;
    private WebView web;
    private String pending;

    @Override public void onCreate(Bundle b) {
        super.onCreate(b);
        if (b != null) pending = b.getString("pending");
        web = new WebView(this);
        setContentView(web);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setTextZoom(Math.min(s.getTextZoom(), 130));
        s.setUserAgentString(s.getUserAgentString() + " RootRecorder/1.5");
        web.setOverScrollMode(WebView.OVER_SCROLL_NEVER);
        web.addJavascriptInterface(new Bridge(), "Native");
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                if (!HOST.equals(u.getHost())) return null;
                String p = u.getPath() == null ? "" : u.getPath().replaceFirst("^/", "");
                String q = u.getEncodedQuery() == null ? "" : u.getEncodedQuery();
                if (p.equals("elev")) return lookup(ELEVATION + q, "image/tiff");
                if (p.matches("md/[A-Za-z0-9_/]+")) return lookup(MARYLAND + p.substring(3) + "?" + q, "image/jpeg");
                if (p.matches("meta/[A-Za-z0-9_/]+")) return lookup(PHOTO_DATES + p.substring(5) + "?" + q, "application/json");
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
    }

    private static WebResourceResponse lookup(String address, String type) {
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL(address).openConnection();
            c.setConnectTimeout(15000);
            c.setReadTimeout(40000);
            c.setRequestProperty("User-Agent", "RootRecorder/1.5");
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
            return new WebResourceResponse("text/plain", "UTF-8", 502, "Unavailable", null, new ByteArrayInputStream(new byte[0]));
        } finally { if (c != null) c.disconnect(); }
    }

    private static String mime(String p) {
        return p.endsWith(".html") ? "text/html" : p.endsWith(".js") ? "text/javascript" : p.endsWith(".css") ? "text/css" : "application/octet-stream";
    }

    @Override protected void onSaveInstanceState(Bundle b) { super.onSaveInstanceState(b); if (pending != null && pending.length() < 200000) b.putString("pending", pending); }

    private static final String NOTIFY = "android.permission.POST_NOTIFICATIONS";
    private boolean mayNotify() { return Build.VERSION.SDK_INT < 33 || checkSelfPermission(NOTIFY) == PackageManager.PERMISSION_GRANTED; }
    @Override public void onRequestPermissionsResult(int code, String[] p, int[] r) { if (code == 5) js("onNotify", mayNotify() ? "yes" : "no"); }

    @Override public void onBackPressed() {
        web.evaluateJavascript("window.onBack?window.onBack():false", new ValueCallback<String>() {
            @Override public void onReceiveValue(String v) { if (!"true".equals(v)) finish(); }
        });
    }

    private void js(String fn, String arg) { web.evaluateJavascript("window." + fn + "&&window." + fn + "(" + JSONObject.quote(arg) + ")", null); }

    static String read(InputStream in) throws IOException {
        try {
            ByteArrayOutputStream o = new ByteArrayOutputStream();
            byte[] buf = new byte[16384];
            int n;
            while ((n = in.read(buf)) > 0) { o.write(buf, 0, n); if (o.size() > MAX) throw new IOException("too big"); }
            return o.toString("UTF-8");
        } finally { in.close(); }
    }

    @Override protected void onActivityResult(int code, int result, Intent data) {
        if (result != RESULT_OK || data == null || data.getData() == null) { if (code == EXPORT) pending = null; return; }
        try {
            if (code == EXPORT) {
                if (pending == null) throw new IOException("nothing to write");
                OutputStream o = getContentResolver().openOutputStream(data.getData());
                try { o.write(pending.getBytes("UTF-8")); } finally { o.close(); }
                pending = null;
                js("onToast", "Backup saved");
            } else if (code == IMPORT) {
                js("onImport", read(getContentResolver().openInputStream(data.getData())));
            }
        } catch (Exception e) {
            js("onToast", code == EXPORT ? "The backup was not saved. Try again." : "That file could not be opened.");
        }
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
        @JavascriptInterface public boolean testNotify() { return mayNotify() && DryJob.tell(MainActivity.this, 99, "Root Recorder", "Dry-spell alerts will look like this."); }
        @JavascriptInterface public void googleMaps(final double lat, final double lon) {
            runOnUiThread(new Runnable() { public void run() {
                try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("https://www.google.com/maps/@?api=1&map_action=map&center=" + lat + "%2C" + lon + "&zoom=21&basemap=satellite"))); } catch (ActivityNotFoundException e) { js("onToast", "Google Maps could not be opened."); }
            }});
        }
        @JavascriptInterface public void exportFile(final String t) {
            runOnUiThread(new Runnable() { public void run() {
                pending = t;
                Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/json").putExtra(Intent.EXTRA_TITLE, "root-recorder-backup.json");
                try { startActivityForResult(i, EXPORT); } catch (ActivityNotFoundException e) { js("onToast", "No file app found on this phone."); }
            }});
        }
        @JavascriptInterface public void importFile() {
            runOnUiThread(new Runnable() { public void run() {
                Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
                try { startActivityForResult(i, IMPORT); } catch (ActivityNotFoundException e) { js("onToast", "No file app found on this phone."); }
            }});
        }
    }
}
