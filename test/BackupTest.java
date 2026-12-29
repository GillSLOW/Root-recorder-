package com.gillslow.plantmap;
import java.io.*;
import java.nio.file.*;
import java.util.zip.*;
public class BackupTest {
  static void ok(boolean b, String m) { System.out.println((b ? "PASS " : "FAIL ") + m); }
  static byte[] zip(String... nameThenText) throws IOException { ByteArrayOutputStream o = new ByteArrayOutputStream(); ZipOutputStream z = new ZipOutputStream(o); for (int i = 0; i < nameThenText.length; i += 2) { z.putNextEntry(new ZipEntry(nameThenText[i])); z.write(nameThenText[i + 1].getBytes("UTF-8")); z.closeEntry(); } z.close(); return o.toByteArray(); }
  static boolean refused(byte[] b, File d) { try { Backup.read(new ByteArrayInputStream(b), d); return false; } catch (IOException e) { return true; } }
  public static void main(String[] a) throws Exception {
    File one = Files.createTempDirectory("one").toFile(), two = Files.createTempDirectory("two").toFile();
    byte[] pic = new byte[300000]; new java.util.Random(1).nextBytes(pic);
    for (String n : new String[]{"abcdefgh1.jpg","abcdefgh1_.jpg","unused999.jpg","waiting.txt"}) Files.write(new File(one, n).toPath(), pic);
    String json = "{\"photos\":[{\"id\":\"abcdefgh1\"}],\"n\":\"\u00e9\"}";
    ByteArrayOutputStream o = new ByteArrayOutputStream(); Backup.write(o, json, one);
    ok(json.equals(Backup.read(new ByteArrayInputStream(o.toByteArray()), two)), "map survives the round trip");
    ok(two.list().length == 2 && java.util.Arrays.equals(pic, Files.readAllBytes(new File(two, "abcdefgh1.jpg").toPath())), "its photos do too, unused ones stay behind");
    ok(json.equals(Backup.read(new ByteArrayInputStream(json.getBytes("UTF-8")), two)), "old plain backups still open");
    Backup.read(new ByteArrayInputStream(zip("map.json", "{}", "photos/../../evil.jpg", "x", "../evil.jpg", "x", "photos/abcdefgh1.jpg", "changed")), two);
    ok(!new File(two.getParentFile(), "evil.jpg").exists() && two.list().length == 2, "odd file names ignored");
    ok(new File(two, "abcdefgh1.jpg").length() == pic.length, "photos already here are not overwritten");
    ok(refused(zip("other.txt", "x"), two), "a zip without a map is refused");
    ok(refused(java.util.Arrays.copyOf(o.toByteArray(), 200000), Files.createTempDirectory("three").toFile()), "a cut-off file is refused");
    long now = System.currentTimeMillis(); new File(one, "unused999.jpg").setLastModified(now - 2 * 86400000L); new File(one, "abcdefgh1.jpg").setLastModified(now - 9 * 86400000L); new File(one, "waiting.txt").setLastModified(now - 9 * 86400000L);
    Files.write(new File(one, "justadded1.jpg").toPath(), pic);
    ok(Backup.tidy(one, json, now) == 1 && !new File(one, "unused999.jpg").exists() && one.list().length == 4, "only old, unused photos are tidied away");
  }}
