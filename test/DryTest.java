package com.gillslow.plantmap;
import org.json.*;
public class DryTest {
  static JSONObject w(String[] d, String[] r) throws Exception { return new JSONObject("{\"daily\":{\"time\":[\"" + String.join("\",\"", d) + "\"],\"precipitation_sum\":[" + String.join(",", r) + "]}}"); }
  static JSONObject cold(String today, double past, double now, double one, double two) throws Exception {
    JSONArray t = new JSONArray(), l = new JSONArray(); java.text.SimpleDateFormat f = new java.text.SimpleDateFormat("yyyy-MM-dd"); long T = f.parse(today).getTime();
    for (int i = -20; i <= 2; i++) { t.put(f.format(new java.util.Date(T + i * 86400000L + 43200000L))); l.put(i < 0 ? past : i == 0 ? now : i == 1 ? one : two); }
    return new JSONObject().put("daily", new JSONObject().put("time", t).put("temperature_2m_min", l)); }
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
    JSONObject fp = new JSONObject("{\"name\":\"Home\",\"lat\":\"39.40\",\"tender\":[\"Tomato\",\"Tomato\",\"Basil\"]}");
    m = DryCheck.frost(fp, cold("2026-04-20", 60, 60, 34, 31), "2026-04-20", "");
    ok("Frost possible tomorrow morning (34\u00b0) and the morning after (31\u00b0). Cover or bring in: Tomato (2), Basil.".equals(m), "frost: " + m);
    ok(DryCheck.frost(fp, cold("2026-04-20", 60, 30, 37, 50), "2026-04-20", "") == null, "this morning's frost is over");
    ok(DryCheck.frost(fp, cold("2026-04-20", 60, 60, 34, 31), "2026-04-20", "2026-04-19") == null, "frost does not repeat the next day");
    ok(DryCheck.frost(fp, cold("2026-10-20", 60, 60, 60, 35), "2026-10-20", "") != null, "first fall frost");
    ok(DryCheck.frost(fp, cold("2026-11-05", 30, 30, 30, 30), "2026-11-05", "") == null, "quiet once fall frosts are routine");
    ok(DryCheck.frost(fp, cold("2026-04-05", 30, 30, 30, 30), "2026-04-05", "") != null, "spring frosts still count");
    ok(DryCheck.frost(fp, cold("2026-01-05", 60, 60, 20, 20), "2026-01-05", "") == null, "quiet in winter");
    ok(DryCheck.frost(fp, w(d, new String[]{"0","0","0","0","0","0","0"}), "2026-07-20", "") == null, "no temperatures, no alert");
    ok(!DryCheck.due("2026-02-15","2026-02-14","") && DryCheck.due("2026-02-15","2026-02-15","") && DryCheck.due("2026-02-15","2026-02-20","") && !DryCheck.due("2026-02-15","2026-02-20","2026-02-15") && DryCheck.due("2026-02-15","2026-02-22","2026-02-15"), "reminders: on the day, late if missed, then weekly");
    ok(DryCheck.daysBetween("2026-03-01","2026-04-01") == 31, "clock change does not lose a day");
  }}