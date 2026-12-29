package com.gillslow.plantmap;

import android.content.*;
import android.database.*;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.*;

/** Lets the app you pick in the send menu read the one file being sent, and nothing else. */
public class ShareProvider extends ContentProvider {
    static final String AUTHORITY = "com.gillslow.plantmap.share";
    static File dir(Context c) { File d = new File(c.getCacheDir(), "share"); d.mkdirs(); return d; }

    private File file(Uri u) throws FileNotFoundException {
        String n = u.getLastPathSegment();
        if (n == null || !n.matches("[A-Za-z0-9_-]{1,80}\\.zip")) throw new FileNotFoundException();
        File f = new File(dir(getContext()), n);
        if (!f.exists()) throw new FileNotFoundException();
        return f;
    }
    @Override public boolean onCreate() { return true; }
    @Override public ParcelFileDescriptor openFile(Uri u, String mode) throws FileNotFoundException {
        if (!"r".equals(mode)) throw new FileNotFoundException();
        return ParcelFileDescriptor.open(file(u), ParcelFileDescriptor.MODE_READ_ONLY);
    }
    @Override public Cursor query(Uri u, String[] want, String s, String[] a, String o) {
        try {
            File f = file(u);
            if (want == null) want = new String[] { OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE };
            Object[] row = new Object[want.length];
            for (int i = 0; i < want.length; i++) row[i] = OpenableColumns.DISPLAY_NAME.equals(want[i]) ? f.getName() : OpenableColumns.SIZE.equals(want[i]) ? (Object) f.length() : null;
            MatrixCursor c = new MatrixCursor(want, 1);
            c.addRow(row);
            return c;
        } catch (FileNotFoundException e) { return null; }
    }
    @Override public String getType(Uri u) { return "application/zip"; }
    @Override public Uri insert(Uri u, ContentValues v) { throw new UnsupportedOperationException(); }
    @Override public int delete(Uri u, String s, String[] a) { throw new UnsupportedOperationException(); }
    @Override public int update(Uri u, ContentValues v, String s, String[] a) { throw new UnsupportedOperationException(); }
}
