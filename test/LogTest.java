package com.gillslow.plantmap;
import java.io.*;
import java.nio.file.*;
public class LogTest {
  static void ok(boolean b, String m) { System.out.println((b ? "PASS " : "FAIL ") + m); }
  public static void main(String[] a) throws Exception {
    LogBook.add("before it is open"); File d = Files.createTempDirectory("log").toFile(); LogBook.open(d);
    LogBook.add("lookup https://x.gov/a/b?lat=39.32192&lon=-76.64395 at 39.32192,-76.64395"); String t = LogBook.text();
    ok(t.contains("https://x.gov/a/b?..") && !t.contains("39.32") && !t.contains("76.64"), "locations taken out: " + t.trim());
    LogBook.add("SyntaxError: Unexpected token, \"{\"name\":\"12 Secret St\"\" is not valid JSON"); LogBook.add("more \"..\"ame\":\"12 Secr\"... text"); LogBook.add("Unexpected token, ...\"ame\":\"12 Secr\"... is not valid JSON"); LogBook.add("bad value 'Grandma\u2019s rose by the back door at Elm'"); ok(!LogBook.text().contains("Secr") && !LogBook.text().contains("Grandma"), "quoted contents taken out");
    LogBook.add("ERROR x is not a function at app.js:120:33"); ok(LogBook.text().contains("app.js:120:33"), "where it broke is kept");
    LogBook.add("CRASH", new IllegalStateException("boom")); ok(LogBook.text().contains("IllegalStateException: boom") && LogBook.text().contains("LogTest.main"), "crash details");
    ok(!LogBook.wasCrash(), "no crash yet"); LogBook.crashed(); ok(LogBook.wasCrash() && !LogBook.wasCrash(), "crash reported once");
    for (int i = 0; i < 6000; i++) LogBook.add("line " + i + " and some padding to fill it"); t = LogBook.text();
    ok(t.length() <= LogBook.MAX && t.contains("line 5999 ") && !t.contains("line 10 ") && t.matches("(?s)\\d\\d-\\d\\d .*") && new File(d, "log.txt").length() <= LogBook.MAX * 2 + 200, "stays small and keeps the newest");
  }}
