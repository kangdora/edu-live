package dev.edulive.ws;

import dev.edulive.common.Js;
import dev.edulive.room.Principal;
import dev.edulive.room.RoomService;
import java.io.IOException;
import java.util.Optional;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.ConcurrentWebSocketSessionDecorator;
import org.springframework.web.socket.handler.TextWebSocketHandler;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

/**
 * First message must be `{type:"auth", token}` within 5 seconds (DESIGN.md 15.3: tokens never go in the URL).
 * Subclasses get the authenticated principal and a thread-safe session.
 */
abstract class AuthSocketHandler extends TextWebSocketHandler {
    static final String PRINCIPAL = "edu.principal";
    static final String SAFE = "edu.safe";
    private static final ScheduledExecutorService TIMER = Executors.newSingleThreadScheduledExecutor(r -> {
        Thread t = new Thread(r, "ws-auth-timeout");
        t.setDaemon(true);
        return t;
    });

    protected final RoomService rooms;
    protected final ObjectMapper mapper;

    AuthSocketHandler(RoomService rooms, ObjectMapper mapper) {
        this.rooms = rooms;
        this.mapper = mapper;
    }

    abstract boolean accepts(Principal p);

    abstract void authenticated(WebSocketSession safe, Principal p);

    abstract void message(WebSocketSession safe, Principal p, JsonNode msg);

    abstract void closed(WebSocketSession safe, Principal p);

    @Override
    public void afterConnectionEstablished(WebSocketSession session) {
        WebSocketSession safe = new ConcurrentWebSocketSessionDecorator(session, 10_000, 1024 * 1024);
        session.getAttributes().put(SAFE, safe);
        TIMER.schedule(() -> {
            if (session.isOpen() && session.getAttributes().get(PRINCIPAL) == null) {
                closeQuietly(session, CloseStatus.POLICY_VIOLATION.withReason("auth timeout"));
            }
        }, 5, TimeUnit.SECONDS);
    }

    @Override
    protected void handleTextMessage(WebSocketSession session, TextMessage message) {
        WebSocketSession safe = (WebSocketSession) session.getAttributes().get(SAFE);
        JsonNode msg;
        try {
            msg = mapper.readTree(message.getPayload());
        } catch (RuntimeException e) {
            SessionHub.send(safe, "{\"type\":\"error\",\"reason\":\"bad_json\"}");
            return;
        }
        Principal p = (Principal) session.getAttributes().get(PRINCIPAL);
        if (p == null) {
            if (!"auth".equals(Js.str(msg, "type"))) {
                closeQuietly(session, CloseStatus.POLICY_VIOLATION.withReason("auth first"));
                return;
            }
            Optional<Principal> who = rooms.authenticate(Js.str(msg, "token")).filter(this::accepts);
            if (who.isEmpty()) {
                SessionHub.send(safe, "{\"type\":\"auth.error\",\"reason\":\"token\"}");
                closeQuietly(session, CloseStatus.POLICY_VIOLATION.withReason("bad token"));
                return;
            }
            session.getAttributes().put(PRINCIPAL, who.get());
            ObjectNode ok = mapper.createObjectNode();
            ok.put("type", "auth.ok");
            ok.put("role", who.get().role());
            ok.put("room", who.get().roomCode());
            if (who.get().isStudent()) ok.put("studentId", who.get().subject());
            SessionHub.send(safe, mapper.writeValueAsString(ok));
            authenticated(safe, who.get());
            return;
        }
        message(safe, p, msg);
    }

    @Override
    public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
        Principal p = (Principal) session.getAttributes().get(PRINCIPAL);
        WebSocketSession safe = (WebSocketSession) session.getAttributes().get(SAFE);
        if (p != null && safe != null) closed(safe, p);
    }

    static void closeQuietly(WebSocketSession s, CloseStatus status) {
        try {
            s.close(status);
        } catch (IOException ignored) {
            // gone already
        }
    }
}
