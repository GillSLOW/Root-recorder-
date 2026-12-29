package com.gillslow.plantmap;
import org.json.*;
public class DryTest {
  static JSONObject w(String[] d, String[] r) throws Exception { return new JSONObject("{\"daily\":{\"time\":[\"" + String.join("\",\"", d) + "\"],\"precipitation_sum\":[" + String.join(",", r) + "]}}"); }
  static void ok(boolean b, String m) { System.out.println((b ? "PASS " : "FAIL ") + m); }
  public static void main(String[] a) throws Exception {
    JSONObject p = new JSONObject("{\"name\":\"Home\",\"lat\":\"39.40\",\"lon\":\"-76.60\",\"plants\":[{\"name\":\"Fig\",\"since\":\"2025-10-01\",\"until\":\"2027-10-01\"},{\"name\":\"Mint\",\"since\":\"2026-07-15\",\"until\":\"2028-07-15\"},{\"name\":\"Grown\",\"since\":\"2024-01-01\",\"until\":\"2026-01-01\"}]}");
    String[] d = {"2026-07-01","2026-07-04","2026-07-05","2026-07-19","2026-07-20","2026-07-21","2026-07-22"};
    String m = DryCheck.message(p, w(d, new String[]{"0","25.4","1","null","0","0","2"}), "2026-07-20", 10, "");
    ok("16 days without a good rain. Could use water: Fig.".equals(m), "alert: " + m);
    ok(DryCheck.message(p, w(d, new String[]{"0","25.4","1","0","0","0","9"}), "2026-07-20", 10, "") == null, "holds off when rain is forecast");
    ok(DryCheck.message(p, w(d, new String[]{"0","25.4","1","0","0","0","0"}), "2026-07-20", 10, "2026-07-18") == null, "does not nag within 4 days");
    ok(DryCheck.message(p, w(d, new String[]{"0","25.4","1","0","0","0","0"}), "2026-07-20", 10, "2026-07-16") != null, "speaks again after 4 days");
    ok(DryCheck.message(p, w(d, new String[]{"0","0","0","8","0","0","0"}), "2026-07-20", 10, "") == null, "quiet after rain");
    ok(DryCheck.message(p, w(d, new String[]{"0","0","0","0","0","0","0"}), "2026-12-20", 10, "") == null, "quiet in winter");
    JSONObject gh = new JSONObject("{\"name\":\"Home\",\"lat\":\"39.40\",\"lon\":\"-76.60\",\"plants\":[{\"name\":\"Lemon\",\"since\":\"2026-07-08\",\"until\":\"\",\"roof\":true},{\"name\":\"Fig\",\"since\":\"2025-10-01\",\"until\":\"2027-10-01\"}]}");
    m = DryCheck.message(gh, w(d, new String[]{"0","0","0","25","0","9","0"}), "2026-07-20", 10, "");
    ok("12 days since watering in the greenhouse. Could use water: Lemon.".equals(m), "greenhouse ignores rain: " + m);
    ok(DryCheck.message(gh, w(d, new String[]{"0","25","0","0","0","0","0"}), "2026-07-20", 10, "").startsWith("16 days without a good rain. Could use water: Lemon, Fig"), "both kinds together");
    org.json.JSONArray many = new org.json.JSONArray();
    for (int i = 0; i < 18; i++) many.put(new JSONObject("{\"name\":\"Blueberry\",\"since\":\"2026-04-01\",\"until\":\"2028-04-01\"}"));
    gh.put("plants", many);
    ok(DryCheck.message(gh, w(d, new String[]{"0","25","0","0","0","0","0"}), "2026-07-20", 10, "").endsWith("water: Blueberry (18)."), "same plant named once");
    ok(DryCheck.daysBetween("2026-03-01","2026-04-01") == 31, "clock change does not lose a day");
  }}