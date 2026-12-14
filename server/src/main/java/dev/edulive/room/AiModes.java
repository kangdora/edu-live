package dev.edulive.room;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/** The instructor's per-mode AI switches (DESIGN-v0.2 5.3, 7). All on when a room is created. */
public final class AiModes {
    public static final List<String> MODES = List.of("hint", "error", "reexplain", "concept", "review");

    private AiModes() {
    }

    public static Map<String, Boolean> allOn() {
        Map<String, Boolean> m = new LinkedHashMap<>();
        for (String mode : MODES) m.put(mode, true);
        return m;
    }

    public static Map<String, Boolean> parse(ObjectMapper mapper, String json) {
        Map<String, Boolean> m = allOn();
        if (json == null || json.isBlank()) return m;
        JsonNode n = mapper.readTree(json);
        for (String mode : MODES) {
            JsonNode v = n.get(mode);
            if (v != null && v.isBoolean()) m.put(mode, v.asBoolean());
        }
        return m;
    }

    /** Applies the switches the instructor sent; unknown modes are ignored. */
    public static Map<String, Boolean> merge(Map<String, Boolean> current, JsonNode changes) {
        Map<String, Boolean> m = new LinkedHashMap<>(current);
        if (changes != null && changes.isObject()) {
            for (String mode : MODES) {
                JsonNode v = changes.get(mode);
                if (v != null && v.isBoolean()) m.put(mode, v.asBoolean());
            }
        }
        return m;
    }
}
