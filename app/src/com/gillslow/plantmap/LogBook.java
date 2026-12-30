package com.gillslow.plantmap;

import java.io.*;
import java.text.SimpleDateFormat;
import java.util.*;

/** A short diary of what the app did, for tracking down problems. Stays on the phone unless someone sends it. No phone features, so it can be tested alone. */
final class LogBook {
    static final int MAX = 60000;
    private static File file, flag;

    static synchronized void open(File dir) { file = new File(dir, "log.txt"); flag = new File(dir, "crashed"); }

    /** Takes out anything that could be a location, a name typed by the user, or a web lookup's details. */
    static String clean(String s) {
        s = String.valueOf(s).replaceAll("(https?://[^\\s?\"')]+)\\?[^\\s\"')]*", "$1?..").replaceAll("-?\\d{1,3}\\.\\d{3,}", "#");
        // from the first double quote on a line to the last: an error can quote a piece of the saved map, quotes and all
        s = s.replaceAll("\"[^\\n]*\"", "\"..\"").replaceAll("'[^'\\n]{25,4000}'", "'..'").replaceAll("\u201c[^\u201d]*\u201d", "\"..\"");
        return s.length() > 3000 ? s.substring(0, 3000) + " .." : s;
    }
    static synchronized void add(String s) {
        if (file == null) return;
        try {
            Writer w = new OutputStreamWriter(new FileOutputStream(file, true), "UTF-8");
            try { w.write(new SimpleDateFormat("MM-dd HH:mm:ss", Locale.US).format(new Date()) + "  " + clean(s).trim() + "\n"); } finally { w.close(); }
            if (file.length() > MAX * 2) { String t = text(); w = new OutputStreamWriter(new FileOutputStream(file), "UTF-8"); try { w.write(t); } finally { w.close(); } }
        } catch (IOException e) { /* a full phone should not stop the app */ }
    }
    static void add(String what, Throwable t) {
        StringWriter w = new StringWriter();
        t.printStackTrace(new PrintWriter(w));
        add(what + ": " + w);
    }
    /** The newest part of the diary, starting on a whole line. */
    static synchronized String text() {
        try {
            if (file == null || !file.exists()) return "";
            String t = Backup.text(new FileInputStream(file));
            return t.length() <= MAX ? t : t.substring(t.indexOf('\n', t.length() - MAX) + 1);
        } catch (IOException e) { return ""; }
    }
    static void crashed() { try { new FileOutputStream(flag).close(); } catch (Exception e) { /* nothing more to do */ } }
    /** True once after a crash. */
    static boolean wasCrash() { return flag != null && flag.delete(); }
    private LogBook() {}
}
