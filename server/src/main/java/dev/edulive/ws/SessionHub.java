package dev.edulive.ws;

import dev.edulive.room.Principal;
import java.io.IOException;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;

/** Open WebSocket sessions by room: students by id, instructors as a set. Sessions are already thread-safe decorators. */
@Component
public class SessionHub {
    private static final Logger log = LoggerFactory.getLogger(SessionHub.class);

    private final Map<String, Map<String, Set<WebSocketSession>>> students = new ConcurrentHashMap<>();
    private final Map<String, Set<WebSocketSession>> instructors = new ConcurrentHashMap<>();

    public void add(Principal p, WebSocketSession s) {
        if (p.isStudent()) {
            students.computeIfAbsent(p.roomCode(), k -> new ConcurrentHashMap<>())
                    .computeIfAbsent(p.subject(), k -> ConcurrentHashMap.newKeySet()).add(s);
        } else {
            instructors.computeIfAbsent(p.roomCode(), k -> ConcurrentHashMap.newKeySet()).add(s);
        }
    }

    public void remove(Principal p, WebSocketSession s) {
        if (p.isStudent()) {
            Map<String, Set<WebSocketSession>> room = students.get(p.roomCode());
            if (room != null) {
                Set<WebSocketSession> set = room.get(p.subject());
                if (set != null) set.removeIf(x -> x.getId().equals(s.getId()));
            }
        } else {
            Set<WebSocketSession> set = instructors.get(p.roomCode());
            if (set != null) set.removeIf(x -> x.getId().equals(s.getId()));
        }
    }

    public boolean hasInstructors(String room) {
        Set<WebSocketSession> set = instructors.get(room);
        return set != null && !set.isEmpty();
    }

    public void toStudent(String room, String studentId, String json) {
        Map<String, Set<WebSocketSession>> r = students.get(room);
        if (r == null) return;
        Set<WebSocketSession> set = r.get(studentId);
        if (set != null) set.forEach(s -> send(s, json));
    }

    public void toStudents(String room, List<String> studentIds, String json) {
        for (String id : studentIds) toStudent(room, id, json);
    }

    public void toAllStudents(String room, String json) {
        Map<String, Set<WebSocketSession>> r = students.get(room);
        if (r != null) r.values().forEach(set -> set.forEach(s -> send(s, json)));
    }

    public void toInstructors(String room, String json) {
        Set<WebSocketSession> set = instructors.get(room);
        if (set != null) set.forEach(s -> send(s, json));
    }

    /** Tells everyone in the room it is closed, then hangs up. */
    public void closeRoom(String room, String json) {
        toAllStudents(room, json);
        toInstructors(room, json);
        Map<String, Set<WebSocketSession>> r = students.remove(room);
        if (r != null) r.values().forEach(set -> set.forEach(SessionHub::close));
        Set<WebSocketSession> i = instructors.remove(room);
        if (i != null) i.forEach(SessionHub::close);
    }

    public static void send(WebSocketSession s, String json) {
        if (!s.isOpen()) return;
        try {
            s.sendMessage(new TextMessage(json));
        } catch (IOException | RuntimeException e) {
            log.debug("send failed on {}: {}", s.getId(), e.toString());
        }
    }

    private static void close(WebSocketSession s) {
        try {
            s.close(CloseStatus.NORMAL);
        } catch (IOException ignored) {
            // already gone
        }
    }
}
