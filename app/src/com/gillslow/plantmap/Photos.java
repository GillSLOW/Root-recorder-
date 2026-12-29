package com.gillslow.plantmap;

import android.content.Context;
import android.graphics.*;
import android.media.ExifInterface;
import android.net.Uri;
import java.io.*;
import org.json.*;

/** Keeps a smaller copy of each plant photo inside the app, plus a thumbnail. Location data in the original is not copied. */
final class Photos {
    /** Plant photos, pictures laid over the map, and thumbnails: longest side in pixels. */
    static final int PLANT = 1600, GROUND = 3600;
    private static final int SMALL = 360;

    /** Outside the phone's automatic cloud backup, which stops working for the map too once an app passes 25 MB. */
    static File dir(Context c) { File d = new File(c.getNoBackupFilesDir(), "photos"); d.mkdirs(); return d; }

    static JSONObject add(Context c, Uri from, int BIG) throws IOException, JSONException {
        File tmp = File.createTempFile("photo", null, c.getCacheDir());
        try {
            InputStream in = c.getContentResolver().openInputStream(from);
            if (in == null) throw new IOException("no picture");
            OutputStream o = new FileOutputStream(tmp);
            try { Backup.copy(in, o, 100L * 1024 * 1024); } finally { o.close(); in.close(); }
            BitmapFactory.Options b = new BitmapFactory.Options();
            b.inJustDecodeBounds = true;
            BitmapFactory.decodeFile(tmp.getPath(), b);
            int side = Math.max(b.outWidth, b.outHeight);
            if (side <= 0) throw new IOException("not a picture");
            b.inJustDecodeBounds = false;
            b.inSampleSize = 1;
            while (side / (b.inSampleSize * 2) >= BIG) b.inSampleSize *= 2;
            Bitmap p = BitmapFactory.decodeFile(tmp.getPath(), b);
            if (p == null) throw new IOException("not a picture");
            int turn = 0;
            String date = "";
            try {
                ExifInterface x = new ExifInterface(tmp.getPath());
                int t = x.getAttributeInt(ExifInterface.TAG_ORIENTATION, 1);
                turn = t == 6 ? 90 : t == 3 ? 180 : t == 8 ? 270 : 0;
                String d = x.getAttribute(ExifInterface.TAG_DATETIME);
                if (d != null && d.matches("\\d{4}:\\d{2}:\\d{2}.*")) date = d.substring(0, 10).replace(':', '-');
            } catch (IOException e) { /* no details in this kind of file */ }
            String id = Long.toString(System.currentTimeMillis(), 36) + Long.toString(100000 + (long) (Math.random() * 1e9), 36);
            Bitmap big = fit(p, BIG, turn);
            write(c, id + "_.jpg", fit(big, SMALL, 0), 75);
            write(c, id + ".jpg", big, 82);
            return new JSONObject().put("id", id).put("date", date);
        } catch (OutOfMemoryError e) {
            throw new IOException("picture too large");
        } finally { tmp.delete(); }
    }
    private static Bitmap fit(Bitmap p, int side, int turn) {
        float k = Math.min(1f, side / (float) Math.max(p.getWidth(), p.getHeight()));
        Matrix m = new Matrix();
        m.setScale(k, k);
        m.postRotate(turn);
        return Bitmap.createBitmap(p, 0, 0, p.getWidth(), p.getHeight(), m, true);
    }
    private static void write(Context c, String name, Bitmap p, int quality) throws IOException {
        File f = new File(dir(c), name), part = new File(dir(c), name + ".part");
        OutputStream o = new FileOutputStream(part);
        try { if (!p.compress(Bitmap.CompressFormat.JPEG, quality, o)) throw new IOException("not saved"); } finally { o.close(); }
        if (!part.renameTo(f)) throw new IOException("not saved");
    }

    /** New photos wait in this list until the page has filed them, in case the phone closed the app while the camera was open. */
    private static File waiting(Context c) { return new File(dir(c), "waiting.txt"); }
    static synchronized String waitingList(Context c) {
        try { return waiting(c).exists() ? Backup.text(new FileInputStream(waiting(c))) : "[]"; } catch (IOException e) { return "[]"; }
    }
    static synchronized void wait(Context c, JSONObject photo) throws IOException, JSONException { store(c, new JSONArray(waitingList(c)).put(photo)); }
    static synchronized void filed(Context c, int n) throws IOException, JSONException {
        JSONArray a = new JSONArray(waitingList(c)), left = new JSONArray();
        for (int i = n; i < a.length(); i++) left.put(a.get(i));
        store(c, left);
    }
    private static void store(Context c, JSONArray a) throws IOException {
        OutputStream o = new FileOutputStream(waiting(c));
        try { o.write(a.toString().getBytes("UTF-8")); } finally { o.close(); }
    }
    private Photos() {}
}
