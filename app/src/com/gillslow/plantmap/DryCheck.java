package com.gillslow.plantmap;

import java.text.ParseException;
import java.text.SimpleDateFormat;
import java.util.*;
import org.json.*;

/** Decides whether to speak up about dry spells, frost and reminders. Plain logic, no phone features, so it can be tested alone. */
final class DryCheck {
    static final double SOAK = 6.35; // a quarter inch, in millimetres

    static int daysBetween(String a, String b) throws ParseException {
        SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
        f.setTimeZone(TimeZone.getTimeZone("UTC"));
        return (int) Math.round((f.parse(b).getTime() - f.parse(a).getTime()) / 864e5);
    }

    static boolean season(String today, double lat) {
        int m = Integer.parseInt(today.substring(5, 7));
        return lat >= 0 ? m >= 4 && m <= 10 : m >= 10 || m <= 4;
    }

    /** One property's message, or null when there is nothing to say. told = the day it last spoke up, or "". */
    static String message(JSONObject place, JSONObject weather, String today, int limit, String told) throws JSONException, ParseException {
        if (!season(today, place.getDouble("lat"))) return null;
        if (told.length() == 10 && daysBetween(told, today) < 4) return null;
        JSONObject d = weather.getJSONObject("daily");
        JSONArray t = d.getJSONArray("time"), r = d.getJSONArray("precipitation_sum");
        String soak = null, first = null;
        boolean coming = false, outdoor = false;
        for (int i = 0; i < t.length(); i++) {
            String day = t.getString(i);
            if (r.isNull(i)) continue;
            if (first == null) first = day;
            boolean wet = r.getDouble(i) >= SOAK;
            if (day.compareTo(today) < 0) { if (wet) soak = day; }
            else if (wet) coming = true; // good rain today or in the forecast: hold off on anything outdoors
        }
        if (first == null) return null;
        if (soak == null) soak = first;
        JSONArray plants = place.getJSONArray("plants");
        List<String> dry = new ArrayList<String>();
        int most = 0, indoors = 0;
        for (int i = 0; i < plants.length(); i++) {
            JSONObject p = plants.getJSONObject(i);
            String since = p.getString("since"), until = p.getString("until");
            if (until.length() == 10 && today.compareTo(until) > 0) continue;
            boolean roof = p.optBoolean("roof"); // in a greenhouse, only watering counts
            if (coming && !roof) continue;
            int n = daysBetween(roof || since.compareTo(soak) > 0 ? since : soak, today);
            if (n < limit) continue;
            dry.add(p.getString("name"));
            if (roof) indoors = Math.max(indoors, n); else { outdoor = true; most = Math.max(most, n); }
        }
        if (dry.isEmpty()) return null;
        return (outdoor ? most : indoors) + (outdoor ? " days without a good rain" : " days since watering in the greenhouse") + ". Could use water: " + names(dry) + ".";
    }
    /** "Tomato (3), Basil and 2 more" */
    static String names(List<String> dry) {
        StringBuilder names = new StringBuilder();
        java.util.LinkedHashMap<String, Integer> kinds = new java.util.LinkedHashMap<>();
        for (String k : dry) kinds.put(k, kinds.containsKey(k) ? kinds.get(k) + 1 : 1);
        int i = 0;
        for (java.util.Map.Entry<String, Integer> k : kinds.entrySet()) {
            if (i == 4) { names.append(" and ").append(kinds.size() - 4).append(" more"); break; }
            names.append(i++ > 0 ? ", " : "").append(k.getKey());
            if (k.getValue() > 1) names.append(" (").append(k.getValue()).append(")");
        }
        return names.toString();
    }

    static final double FROST = 36; // degrees F: the ground can frost while the air is still a little above freezing

    static boolean frostSeason(String today, double lat) {
        String d = today.substring(5);
        return lat >= 0 ? d.compareTo("03-15") >= 0 && d.compareTo("11-20") <= 0 : d.compareTo("09-15") >= 0 || d.compareTo("05-20") <= 0;
    }
    static boolean spring(String today, double lat) { int m = Integer.parseInt(today.substring(5, 7)); return lat >= 0 ? m <= 6 : m >= 9; }

    /** Frost in the next two nights. In fall it goes quiet after the third frost in two weeks, when tender plants are done anyway. */
    static String frost(JSONObject place, JSONObject weather, String today, String told) throws JSONException, ParseException {
        if (!frostSeason(today, place.getDouble("lat"))) return null;
        if (told.length() == 10 && daysBetween(told, today) < 2) return null;
        JSONObject d = weather.getJSONObject("daily");
        JSONArray t = d.getJSONArray("time"), low = d.optJSONArray("temperature_2m_min");
        if (low == null) return null;
        int past = 0;
        String when = "";
        for (int i = 0; i < t.length(); i++) {
            if (low.isNull(i) || low.getDouble(i) > FROST) continue;
            int n = daysBetween(today, t.getString(i));
            if (n <= 0) { if (n >= -14) past++; }
            else if (n <= 2) when += (when.isEmpty() ? "" : " and ") + (n == 1 ? "tomorrow morning" : "the morning after") + " (" + Math.round(low.getDouble(i)) + "\u00b0)";
        }
        if (when.isEmpty() || (!spring(today, place.getDouble("lat")) && past >= 3)) return null;
        JSONArray a = place.optJSONArray("tender");
        List<String> tender = new ArrayList<String>();
        if (a != null) for (int i = 0; i < a.length(); i++) tender.add(a.getString(i));
        return "Frost possible " + when + ". " + (tender.isEmpty() ? "Cover or bring in anything tender." : "Cover or bring in: " + names(tender) + ".");
    }

    /** A reminder speaks up on its day, then once a week until it is done. */
    static boolean due(String day, String today, String told) throws ParseException {
        return day.length() == 10 && day.compareTo(today) <= 0 && (told.length() != 10 || daysBetween(told, today) >= 7);
    }
    private DryCheck() {}
}
