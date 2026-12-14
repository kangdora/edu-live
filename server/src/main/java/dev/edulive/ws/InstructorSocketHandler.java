package dev.edulive.ws;

import dev.edulive.common.Js;
import dev.edulive.event.EventService;
import dev.edulive.room.AiModes;
import dev.edulive.room.Principal;
import dev.edulive.room.RoomService;
import dev.edulive.state.RoomStateService;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.WebSocketSession;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

/** /ws/instructor: state out, class control in (protocol/README.md 2.3, 2.4). */
@Component
public class InstructorSocketHandler extends AuthSocketHandler {
    static final Set<String> COMMANDS = Set.of(
            "cmd.announce", "cmd.hint.push", "cmd.unlock", "cmd.hand.reply", "cmd.snapshot.request", "cmd.follow");
    private static final int MAX_TEXT = 2000;

    private final SessionHub hub;
    private final EventService events;
    private final RoomStateService states;

    public InstructorSocketHandler(RoomService rooms, ObjectMapper mapper, SessionHub hub, EventService events,
                                   RoomStateService states) {
        super(rooms, mapper);
        this.hub = hub;
        this.events = events;
        this.states = states;
    }

    @Override
    boolean accepts(Principal p) {
        return p.isInstructor();
    }

    @Override
    void authenticated(WebSocketSession safe, Principal p) {
        hub.add(p, safe);
        SessionHub.send(safe, states.stateMessage(p.roomCode()));
    }

    @Override
    void message(WebSocketSession safe, Principal p, JsonNode msg) {
        String type = Js.str(msg, "type");
        if ("send".equals(type)) {
            send(safe, p, msg);
        } else if ("hand.resolve".equals(type)) {
            String studentId = Js.str(msg, "studentId");
            if (studentId == null) {
                error(safe, "studentId required");
                return;
            }
            events.record(p.roomCode(), studentId, "hand.resolved", mapper.createObjectNode());
            hub.toStudent(p.roomCode(), studentId, "{\"type\":\"cmd.hand.resolved\",\"payload\":{}}");
        } else if ("ai.modes".equals(type)) {
            Map<String, Boolean> current = rooms.find(p.roomCode()).map(rooms::aiModes).orElse(AiModes.allOn());
            Map<String, Boolean> modes = rooms.setAiModes(p.roomCode(), AiModes.merge(current, msg.get("enabled")));
            states.setAiModes(p.roomCode(), modes);
            hub.toAllStudents(p.roomCode(), StudentSocketHandler.modesMessage(mapper, modes));
        } else {
            error(safe, "unknown type " + type);
        }
    }

    private void send(WebSocketSession safe, Principal p, JsonNode msg) {
        JsonNode cmd = msg.get("cmd");
        String cmdType = Js.str(cmd, "type");
        if (cmdType == null || !COMMANDS.contains(cmdType)) {
            error(safe, "unknown command " + cmdType);
            return;
        }
        JsonNode payload = cmd.get("payload");
        if (payload == null || !payload.isObject()) payload = mapper.createObjectNode();
        String text = Js.str(payload, "text");
        if (text != null && text.length() > MAX_TEXT) {
            error(safe, "text too long");
            return;
        }
        ObjectNode out = mapper.createObjectNode();
        out.put("type", cmdType);
        out.set("payload", payload);
        String json = mapper.writeValueAsString(out);
        JsonNode target = msg.get("target");
        if (Js.bool(target, "all", false)) {
            hub.toAllStudents(p.roomCode(), json);
            return;
        }
        List<String> ids = Js.strings(target, "students");
        if (ids.isEmpty()) {
            error(safe, "target required");
            return;
        }
        hub.toStudents(p.roomCode(), ids, json);
        if ("cmd.hand.reply".equals(cmdType)) {
            for (String id : ids) {
                ObjectNode ev = mapper.createObjectNode();
                ev.put("text", text);
                events.record(p.roomCode(), id, "hand.replied", ev);
            }
        }
    }

    private void error(WebSocketSession safe, String reason) {
        ObjectNode err = mapper.createObjectNode();
        err.put("type", "error");
        err.put("reason", reason);
        SessionHub.send(safe, mapper.writeValueAsString(err));
    }

    @Override
    void closed(WebSocketSession safe, Principal p) {
        hub.remove(p, safe);
    }
}
