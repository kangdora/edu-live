package dev.edulive.common;

import java.util.ArrayList;
import java.util.List;
import tools.jackson.databind.JsonNode;

/** Small null-safe readers for JSON from clients (Jackson 3). */
public final class Js {
    private Js() {
    }

    public static String str(JsonNode node, String key) {
        if (node == null) return null;
        JsonNode v = node.get(key);
        return v != null && v.isString() ? v.stringValue() : null;
    }

    public static String str(JsonNode node, String key, int maxLength) {
        String s = str(node, key);
        return s == null || s.length() <= maxLength ? s : s.substring(0, maxLength);
    }

    public static int integer(JsonNode node, String key, int fallback) {
        if (node == null) return fallback;
        JsonNode v = node.get(key);
        return v != null && v.isNumber() ? v.asInt() : fallback;
    }

    public static boolean bool(JsonNode node, String key, boolean fallback) {
        if (node == null) return fallback;
        JsonNode v = node.get(key);
        return v != null && v.isBoolean() ? v.asBoolean() : fallback;
    }

    public static List<String> strings(JsonNode node, String key) {
        List<String> out = new ArrayList<>();
        if (node == null) return out;
        JsonNode v = node.get(key);
        if (v != null && v.isArray()) {
            for (JsonNode e : v.values()) {
                if (e.isString()) out.add(e.stringValue());
            }
        }
        return out;
    }
}
