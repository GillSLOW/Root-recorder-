package com.gillslow.plantmap;

import java.io.*;
import java.util.regex.Pattern;
import java.util.zip.*;

/** Backup files: a zip holding map.json and the photos it mentions. Older backups were plain text. No phone features, so it can be tested alone. */
final class Backup {
    static final int MAX_TEXT = 20 * 1024 * 1024, MAX_PHOTO = 15 * 1024 * 1024, MAX_COUNT = 20000;
    private static final Pattern PHOTO = Pattern.compile("photos/([a-z0-9]{8,24}_?\\.jpg)");

    static void copy(InputStream in, OutputStream out, long max) throws IOException {
        byte[] buf = new byte[16384];
        long sum = 0;
        int n;
        while ((n = in.read(buf)) > 0) { sum += n; if (sum > max) throw new IOException("too big"); out.write(buf, 0, n); }
    }
    static String text(InputStream in) throws IOException {
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        copy(in, o, MAX_TEXT);
        return o.toString("UTF-8");
    }

    static void write(OutputStream out, String json, File photos) throws IOException {
        ZipOutputStream z = new ZipOutputStream(new BufferedOutputStream(out));
        z.putNextEntry(new ZipEntry("map.json"));
        z.write(json.getBytes("UTF-8"));
        z.closeEntry();
        z.setLevel(Deflater.NO_COMPRESSION);
        File[] all = photos.listFiles();
        if (all != null) for (File f : all) {
            String n = f.getName();
            if (!PHOTO.matcher("photos/" + n).matches() || !json.contains("\"" + n.replace("_", "").replace(".jpg", "") + "\"")) continue;
            z.putNextEntry(new ZipEntry("photos/" + n));
            InputStream in = new FileInputStream(f);
            try { copy(in, z, MAX_PHOTO); } finally { in.close(); }
            z.closeEntry();
        }
        z.close();
    }

    /** Returns the map's text and puts any photos in place. Photos already on the phone are left alone. */
    static String read(InputStream raw, File photos) throws IOException {
        BufferedInputStream in = new BufferedInputStream(raw);
        in.mark(4);
        boolean zip = in.read() == 'P' && in.read() == 'K';
        in.reset();
        if (!zip) return text(in);
        String json = null;
        int count = 0;
        ZipInputStream z = new ZipInputStream(in);
        for (ZipEntry e; (e = z.getNextEntry()) != null; ) {
            if (++count > MAX_COUNT) throw new IOException("too many files");
            java.util.regex.Matcher m = PHOTO.matcher(e.getName());
            if (e.getName().equals("map.json")) json = text(z);
            else if (m.matches()) {
                File f = new File(photos, m.group(1)), tmp = new File(photos, m.group(1) + ".part");
                if (f.exists()) { f.setLastModified(System.currentTimeMillis()); continue; }
                OutputStream o = new FileOutputStream(tmp);
                boolean whole = false;
                try { copy(z, o, MAX_PHOTO); whole = true; } finally { o.close(); if (!whole) tmp.delete(); }
                if (!tmp.renameTo(f)) throw new IOException("could not save a photo");
            }
        }
        if (json == null) throw new IOException("no map in this file");
        return json;
    }

    /** Deletes photos no longer mentioned anywhere, but only after a day, so nothing just added or just opened is lost. */
    static int tidy(File photos, String used, long now) {
        int gone = 0;
        File[] all = photos.listFiles();
        if (all != null) for (File f : all)
            if (f.getName().contains(".jpg") && !used.contains("\"" + f.getName().replaceAll("_?\\.jpg(\\.part)?$", "") + "\"") && now - f.lastModified() > 864e5 && f.delete()) gone++;
        return gone;
    }
    private Backup() {}
}
