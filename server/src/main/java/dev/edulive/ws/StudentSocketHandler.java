package dev.edulive.ws;

import dev.edulive.event.EventService;
import dev.edulive.room.Principal;
import dev.edulive.room.RoomService;
import dev.edulive.state.RoomStateService;
import java.util.Map;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.WebSocketSession;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

/** /ws/student: events in, acks and commands out (protocol/README.md 2.1, 2.2). */
@Component
public class StudentSocketHandler extends AuthSocketHandler {
    private final SessionHub hub;
    private final EventService events;
    private final RoomStateService states;

    public StudentSocketHandler(RoomService rooms, ObjectMapper mapper, SessionHub hub, EventService events,
                                RoomStateService states) {
        super(rooms, mapper);
        this.hub = hub;
        this.events = events;
        this.states = states;
    }

    @Override
    boolean accepts(Principal p) {
        return p.isStudent();
    }

    @Override
    void authenticated(WebSocketSession safe, Principal p) {
        hub.add(p, safe);
        states.connected(p.roomCode(), p.subject(), +1);
        rooms.find(p.roomCode()).ifPresent(room -> SessionHub.send(safe, modesMessage(mapper, rooms.aiModes(room))));
    }

    @Override
    void message(WebSocketSession safe, Principal p, JsonNode msg) {
        try {
            String id = events.ingest(p, msg);
            SessionHub.send(safe, "{\"type\":\"ack\",\"id\":\"" + id + "\"}");
        } catch (EventService.InvalidEvent e) {
            ObjectNode err = mapper.createObjectNode();
            err.put("type", "error");
            err.put("reason", e.getMessage());
            JsonNode id = msg == null ? null : msg.get("id");
            if (id != null) err.set("id", id);
            SessionHub.send(safe, mapper.writeValueAsString(err));
        }
    }

    @Override
    void closed(WebSocketSession safe, Principal p) {
        hub.remove(p, safe);
        states.connected(p.roomCode(), p.subject(), -1);
    }

    static String modesMessage(ObjectMapper mapper, Map<String, Boolean> modes) {
        ObjectNode m = mapper.createObjectNode();
        m.put("type", "cmd.ai.modes");
        ObjectNode enabled = m.putObject("payload").putObject("enabled");
        modes.forEach(enabled::put);
        return mapper.writeValueAsString(m);
    }
}
