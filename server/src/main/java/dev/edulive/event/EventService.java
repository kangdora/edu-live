package dev.edulive.event;

import dev.edulive.common.Js;
import dev.edulive.room.Principal;
import dev.edulive.room.RoomService;
import dev.edulive.state.RoomStateService;
import java.time.Duration;
import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.stereotype.Service;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

/** Takes student events (protocol/README.md 2.1) and server events, stores them once and updates the room state. */
@Service
public class EventService {
    public static final Set<String> STUDENT_TYPES = Set.of(
            "session.joined", "task.opened", "task.status", "check.completed", "snapshot.code", "hint.shown",
            "section.reexplain", "reaction.sent", "hand.raised", "hand.lowered", "heartbeat");
    static final int MAX_SNAPSHOT_CHARS = 200 * 1024;
    static final int MAX_PAYLOAD_CHARS = 256 * 1024;
    private static final Duration TOUCH_EVERY = Duration.ofMinutes(1);

    private final EventStore store;
    private final RoomStateService states;
    private final RoomService rooms;
    private final ObjectMapper mapper;
    private final Map<String, Instant> lastTouch = new ConcurrentHashMap<>();

    public EventService(EventStore store, RoomStateService states, RoomService rooms, ObjectMapper mapper) {
        this.store = store;
        this.states = states;
        this.rooms = rooms;
        this.mapper = mapper;
    }

    public static class InvalidEvent extends RuntimeException {
        public InvalidEvent(String message) {
            super(message);
        }
    }

    /** Validates, stores (once per id) and applies a student event. Returns the event id to ack. */
    public String ingest(Principal p, JsonNode env) {
        if (env == null || !env.isObject()) throw new InvalidEvent("not an object");
        if (Js.integer(env, "v", 0) != 1) throw new InvalidEvent("unsupported v");
        String idText = Js.str(env, "id");
        UUID id;
        try {
            id = UUID.fromString(idText == null ? "" : idText);
        } catch (IllegalArgumentException e) {
            throw new InvalidEvent("id must be a uuid");
        }
        String type = Js.str(env, "type");
        if (type == null || !STUDENT_TYPES.contains(type)) throw new InvalidEvent("unknown type " + type);
        JsonNode payload = env.get("payload");
        if (payload == null || payload.isNull()) payload = mapper.createObjectNode();
        if (!payload.isObject()) throw new InvalidEvent("payload must be an object");
        String json = mapper.writeValueAsString(payload);
        if (json.length() > MAX_PAYLOAD_CHARS) throw new InvalidEvent("payload too large");
        if ("snapshot.code".equals(type)) checkSnapshot(payload);
        Instant ts = Instant.now();
        String tsText = Js.str(env, "ts");
        if (tsText != null) {
            try {
                Instant client = Instant.parse(tsText);
                // trust the client clock only roughly: classroom PCs are often off
                if (Duration.between(client, ts).abs().compareTo(Duration.ofHours(12)) < 0) ts = client;
            } catch (DateTimeParseException ignored) {
                // keep the server time
            }
        }
        if (store.insert(id, p.roomCode(), p.subject(), type, ts, json)) {
            states.apply(p.roomCode(), p.subject(), type, payload, ts);
            touch(p.roomCode());
        }
        return id.toString();
    }

    /** Stores and applies an event the server itself produces (ai.answered, hand.resolved, hand.replied). */
    public void record(String roomCode, String studentId, String type, ObjectNode payload) {
        Instant now = Instant.now();
        store.insert(UUID.randomUUID(), roomCode, studentId, type, now, mapper.writeValueAsString(payload));
        states.apply(roomCode, studentId, type, payload, now);
        touch(roomCode);
    }

    private void checkSnapshot(JsonNode payload) {
        JsonNode files = payload.get("files");
        if (files == null || !files.isArray()) throw new InvalidEvent("snapshot needs files");
        int total = 0;
        for (JsonNode f : files.values()) {
            String c = Js.str(f, "content");
            total += c == null ? 0 : c.length();
        }
        if (total > MAX_SNAPSHOT_CHARS) throw new InvalidEvent("snapshot too large");
    }

    private void touch(String room) {
        Instant now = Instant.now();
        Instant last = lastTouch.get(room);
        if (last == null || Duration.between(last, now).compareTo(TOUCH_EVERY) > 0) {
            lastTouch.put(room, now);
            rooms.touch(room);
        }
    }
}
