package dev.edulive.state;

import dev.edulive.config.EduProperties;
import dev.edulive.event.EventStore;
import dev.edulive.pack.CoursePack;
import dev.edulive.pack.PackService;
import dev.edulive.room.AiModes;
import dev.edulive.room.Room;
import dev.edulive.room.RoomRepository;
import dev.edulive.ws.SessionHub;
import java.time.Instant;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Consumer;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

/** Keeps each room's state in memory, rebuilt from the event log on first use, and pushes it to instructors. */
@Service
public class RoomStateService {
    private static final Logger log = LoggerFactory.getLogger(RoomStateService.class);

    private final Map<String, RoomState> rooms = new ConcurrentHashMap<>();
    private final RoomRepository roomRepo;
    private final PackService packs;
    private final EventStore events;
    private final SessionHub hub;
    private final ObjectMapper mapper;
    private final EduProperties props;

    public RoomStateService(RoomRepository roomRepo, PackService packs, EventStore events, SessionHub hub,
                            ObjectMapper mapper, EduProperties props) {
        this.roomRepo = roomRepo;
        this.packs = packs;
        this.events = events;
        this.hub = hub;
        this.mapper = mapper;
        this.props = props;
    }

    public RoomState get(String code) {
        return rooms.computeIfAbsent(code, this::load);
    }

    private RoomState load(String code) {
        Room room = roomRepo.findRoom(code).orElseThrow(() -> new IllegalStateException("no room " + code));
        CoursePack pack = null;
        try {
            pack = packs.load(room.courseId(), room.courseVersion());
        } catch (RuntimeException e) {
            log.warn("room {}: cannot load pack {}@{}: {}", code, room.courseId(), room.courseVersion(), e.toString());
        }
        RoomState s = new RoomState(code, pack);
        s.title = room.title();
        s.courseId = room.courseId();
        s.courseVersion = room.courseVersion();
        s.aiEnabled = room.aiEnabled();
        s.aiModes = AiModes.parse(mapper, room.aiModesJson());
        s.closed = room.closed();
        roomRepo.students(code).forEach(st -> s.addStudent(st.id(), st.displayName(), st.seat()));
        for (EventStore.StoredEvent e : events.forRoom(code)) {
            try {
                s.apply(e.type(), e.studentId(), mapper.readTree(e.payload()), e.ts());
            } catch (RuntimeException ex) {
                log.warn("room {}: skipping event {} ({}): {}", code, e.id(), e.type(), ex.toString());
            }
        }
        return s;
    }

    /** Runs f on the room state under its lock. */
    public void update(String code, Consumer<RoomState> f) {
        RoomState s = get(code);
        synchronized (s) {
            f.accept(s);
            s.dirty = true;
        }
    }

    public void apply(String code, String studentId, String type, JsonNode payload, Instant at) {
        RoomState s = get(code);
        synchronized (s) {
            s.apply(type, studentId, payload, at);
        }
    }

    public void addStudent(String code, String id, String name, String seat) {
        RoomState s = rooms.get(code);
        if (s == null) return;  // loaded from the database later
        synchronized (s) {
            s.addStudent(id, name, seat);
        }
    }

    public void connected(String code, String studentId, int delta) {
        update(code, s -> {
            RoomState.StudentState st = s.student(studentId);
            if (st != null) st.connections = Math.max(0, st.connections + delta);
        });
    }

    public void setAiModes(String code, Map<String, Boolean> modes) {
        update(code, s -> s.aiModes = modes);
    }

    public void markClosed(String code) {
        RoomState s = rooms.remove(code);
        if (s != null) {
            synchronized (s) {
                s.closed = true;
            }
        }
    }

    /** The student's highest hint level and status for a task, for the tutor's order check. */
    public record TaskView(int hintLevel, String status) {
    }

    public TaskView task(String code, String studentId, String taskId) {
        RoomState s = get(code);
        synchronized (s) {
            RoomState.StudentState st = s.student(studentId);
            RoomState.TaskState t = st == null ? null : st.tasks.get(taskId);
            return t == null ? new TaskView(0, "new") : new TaskView(t.hintLevel, t.status);
        }
    }

    public int aiToday(String code) {
        RoomState s = get(code);
        synchronized (s) {
            return s.aiToday(Instant.now());
        }
    }

    public Optional<ObjectNode> latestCode(String code, String studentId) {
        RoomState s = get(code);
        synchronized (s) {
            ObjectNode n = s.latestCode.get(studentId);
            return Optional.ofNullable(n == null ? null : n.deepCopy());
        }
    }

    public String stateMessage(String code) {
        RoomState s = get(code);
        synchronized (s) {
            s.dirty = false;
            ObjectNode msg = mapper.createObjectNode();
            msg.put("type", "state");
            msg.set("state", s.toJson(mapper, Instant.now(), props.tutor().roomDailyLimit()));
            return mapper.writeValueAsString(msg);
        }
    }

    /** Pushes changed states to connected instructors, at most once a second (protocol/README.md 2.4). */
    @Scheduled(fixedDelay = 1000)
    public void flush() {
        Instant now = Instant.now();
        for (RoomState s : rooms.values()) {
            if (!hub.hasInstructors(s.code)) continue;
            boolean send;
            synchronized (s) {
                boolean recent = s.hasRecentReactions(now);
                send = s.dirty || recent;
            }
            if (send) hub.toInstructors(s.code, stateMessage(s.code));
        }
    }

    /** Read-only access for the signals CSV. */
    public <T> T read(String code, java.util.function.Function<RoomState, T> f) {
        RoomState s = get(code);
        synchronized (s) {
            return f.apply(s);
        }
    }
}
