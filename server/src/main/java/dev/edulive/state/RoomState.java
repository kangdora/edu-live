package dev.edulive.state;

import dev.edulive.common.Js;
import dev.edulive.pack.CoursePack;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

/**
 * One room's live picture for the dashboard (DESIGN.md 15.4, protocol/README.md 2.4), built by replaying events.
 * Not thread-safe: callers synchronize on the instance.
 */
public final class RoomState {
    static final int AI_LOG_SIZE = 100;
    static final Duration REACTION_WINDOW = Duration.ofMinutes(2);
    static final int STUCK_STREAK = 3;

    final String code;
    String title;
    String courseId;
    String courseVersion;
    boolean aiEnabled;
    Map<String, Boolean> aiModes;
    boolean closed;
    final CoursePack pack;

    final Map<String, StudentState> students = new LinkedHashMap<>();
    final Deque<Reaction> reactions = new ArrayDeque<>();
    final Map<String, Map<String, Integer>> hard = new LinkedHashMap<>();
    final Map<String, Map<String, Fail>> failures = new LinkedHashMap<>();
    final Deque<AiEntry> aiLog = new ArrayDeque<>();
    final Map<String, ObjectNode> latestCode = new LinkedHashMap<>();
    LocalDate aiDay = LocalDate.now(ZoneOffset.UTC);
    int aiToday;
    boolean dirty = true;

    RoomState(String code, CoursePack pack) {
        this.code = code;
        this.pack = pack;
    }

    record Reaction(Instant at, String kind) {
    }

    static final class Fail {
        int fails;
        final Set<String> students = new HashSet<>();
    }

    record Hand(Instant raisedAt, String taskId, String text) {
    }

    record AiEntry(Instant at, String studentId, String taskId, String mode, Integer level, boolean ok, String note,
                   String question, String sectionId, String text, String followupQuestion, String summaryKo,
                   List<String> validatorFailures) {
    }

    static final class StudentState {
        final String id;
        String name;
        String seat;
        int connections;
        String currentTask;
        Instant lastSeen;
        Hand hand;
        String lastReply;
        final Map<String, TaskState> tasks = new LinkedHashMap<>();

        StudentState(String id, String name, String seat) {
            this.id = id;
            this.name = name;
            this.seat = seat;
        }

        TaskState task(String taskId) {
            return tasks.computeIfAbsent(taskId, k -> new TaskState());
        }
    }

    static final class TaskState {
        String status = "new";
        int attempts;
        List<String> failing = new ArrayList<>();
        int hintLevel;
        int hard;
        final Map<String, Integer> hardBySection = new LinkedHashMap<>();
        final Map<String, Integer> testFails = new LinkedHashMap<>();
        final Map<String, Integer> failStreak = new LinkedHashMap<>();
        boolean stuck;
        Instant updatedAt;
    }

    public StudentState student(String id) {
        return students.get(id);
    }

    void addStudent(String id, String name, String seat) {
        students.computeIfAbsent(id, k -> new StudentState(id, name, seat));
        dirty = true;
    }

    /** Applies one event. Unknown types and events of unknown students are ignored. */
    void apply(String type, String studentId, JsonNode p, Instant at) {
        StudentState s = studentId == null ? null : students.get(studentId);
        if (s == null) return;
        if (s != null && at != null && (s.lastSeen == null || at.isAfter(s.lastSeen))) s.lastSeen = at;
        String taskId = Js.str(p, "taskId");
        switch (type) {
            case "task.opened" -> {
                if (taskId != null) {
                    s.currentTask = taskId;
                    s.task(taskId).updatedAt = at;
                }
            }
            case "heartbeat" -> {
                if (taskId != null) s.currentTask = taskId;
            }
            case "task.status" -> {
                if (taskId != null) {
                    TaskState t = s.task(taskId);
                    String status = Js.str(p, "status");
                    if (status != null) t.status = status;
                    t.attempts = Math.max(t.attempts, Js.integer(p, "attempts", t.attempts));
                    t.updatedAt = at;
                }
            }
            case "check.completed" -> {
                if (taskId == null) break;
                TaskState t = s.task(taskId);
                t.attempts = Math.max(t.attempts + 1, Js.integer(p, "attempt", 0));
                boolean passed = Js.bool(p, "passed", false);
                List<String> failing = new ArrayList<>();
                JsonNode results = p.get("results");
                if (results != null && results.isArray()) {
                    for (JsonNode r : results.values()) {
                        String id = Js.str(r, "id");
                        if (id != null && !"pass".equals(Js.str(r, "status"))) failing.add(id);
                    }
                }
                t.failing = failing;
                t.status = passed ? "passed" : "failed";
                for (String test : failing) {
                    t.testFails.merge(test, 1, Integer::sum);
                    Fail f = failures.computeIfAbsent(taskId, k -> new LinkedHashMap<>()).computeIfAbsent(test, k -> new Fail());
                    f.fails++;
                    f.students.add(studentId);
                }
                t.failStreak.keySet().retainAll(failing);
                for (String test : failing) t.failStreak.merge(test, 1, Integer::sum);
                t.stuck = !passed && t.failStreak.values().stream().anyMatch(n -> n >= STUCK_STREAK);
                t.updatedAt = at;
            }
            case "snapshot.code" -> {
                if (p instanceof ObjectNode o) {
                    ObjectNode copy = o.deepCopy();
                    copy.put("at", String.valueOf(at));
                    latestCode.put(studentId, copy);
                }
            }
            case "hint.shown" -> {
                if (taskId != null) {
                    TaskState t = s.task(taskId);
                    t.hintLevel = Math.max(t.hintLevel, Js.integer(p, "level", 0));
                }
            }
            case "section.reexplain" -> {
                String section = Js.str(p, "sectionId");
                if (taskId != null && section != null) {
                    TaskState t = s.task(taskId);
                    t.hard++;
                    t.hardBySection.merge(section, 1, Integer::sum);
                    hard.computeIfAbsent(taskId, k -> new LinkedHashMap<>()).merge(section, 1, Integer::sum);
                }
            }
            case "reaction.sent" -> {
                String kind = Js.str(p, "kind");
                if (kind != null) reactions.addLast(new Reaction(at, kind));
            }
            case "hand.raised" -> {
                s.hand = new Hand(at, taskId, Js.str(p, "text"));
                s.lastReply = null;  // a reply belongs to the hand it answered
            }
            case "hand.lowered", "hand.resolved" -> s.hand = null;
            case "hand.replied" -> s.lastReply = Js.str(p, "text");
            case "ai.answered" -> {
                List<String> failures = Js.strings(p, "validatorFailures");
                Integer level = p.has("level") && p.get("level").isNumber() ? p.get("level").asInt() : null;
                boolean ok = Js.bool(p, "ok", false);
                aiLog.addFirst(new AiEntry(at, studentId, taskId, Js.str(p, "mode"), level, ok, Js.str(p, "note"),
                        Js.str(p, "question"), Js.str(p, "sectionId"), Js.str(p, "text"), Js.str(p, "followupQuestion"),
                        Js.str(p, "summaryKo"), failures));
                while (aiLog.size() > AI_LOG_SIZE) aiLog.removeLast();
                LocalDate day = at.atZone(ZoneOffset.UTC).toLocalDate();
                if (!day.equals(aiDay)) {
                    aiDay = day;
                    aiToday = 0;
                }
                aiToday++;
                if (ok && taskId != null && "hint".equals(Js.str(p, "mode")) && level != null) {
                    TaskState t = s.task(taskId);
                    t.hintLevel = Math.max(t.hintLevel, level);
                }
            }
            default -> {
                return;
            }
        }
        dirty = true;
    }

    int aiToday(Instant now) {
        return now.atZone(ZoneOffset.UTC).toLocalDate().equals(aiDay) ? aiToday : 0;
    }

    boolean hasRecentReactions(Instant now) {
        Instant cutoff = now.minus(REACTION_WINDOW);
        while (!reactions.isEmpty() && reactions.peekFirst().at().isBefore(cutoff)) {
            reactions.pollFirst();
            dirty = true;
        }
        return !reactions.isEmpty();
    }

    /** The `state` object of protocol/README.md 2.4. */
    ObjectNode toJson(ObjectMapper mapper, Instant now, int aiLimit) {
        ObjectNode st = mapper.createObjectNode();
        st.put("serverTime", now.toString());
        ObjectNode room = st.putObject("room");
        room.put("code", code);
        room.put("title", title);
        room.put("courseId", courseId);
        room.put("courseVersion", courseVersion);
        room.put("aiEnabled", aiEnabled);
        ObjectNode modes = room.putObject("aiModes");
        aiModes.forEach(modes::put);
        room.put("closed", closed);

        ObjectNode course = st.putObject("course");
        if (pack != null) {
            course.put("title", pack.title());
            course.put("language", pack.language());
            ArrayNode lessons = course.putArray("lessons");
            for (CoursePack.Lesson l : pack.lessons()) {
                ObjectNode ln = lessons.addObject();
                ln.put("id", l.id());
                ln.put("title", l.title());
                ArrayNode items = ln.putArray("items");
                for (String itemId : l.itemIds()) {
                    pack.item(itemId).ifPresent(i -> {
                        ObjectNode in = items.addObject();
                        in.put("id", i.id());
                        in.put("title", i.title());
                        in.put("kind", i.kind());
                        ArrayNode secs = in.putArray("sections");
                        i.sections().forEach(sec -> secs.addObject().put("id", sec.id()).put("title", sec.title()));
                        ArrayNode tests = in.putArray("tests");
                        i.tests().forEach(t -> tests.addObject().put("id", t.id()).put("title", t.title()));
                    });
                }
            }
        } else {
            course.putArray("lessons");
        }

        ArrayNode list = st.putArray("students");
        for (StudentState s : students.values()) {
            ObjectNode sn = list.addObject();
            sn.put("id", s.id);
            sn.put("name", s.name);
            sn.put("seat", s.seat);
            sn.put("online", s.connections > 0);
            if (s.currentTask == null) sn.putNull("currentTask");
            else sn.put("currentTask", s.currentTask);
            if (s.lastSeen == null) sn.putNull("lastSeen");
            else sn.put("lastSeen", s.lastSeen.toString());
            if (s.hand == null) {
                sn.putNull("hand");
            } else {
                ObjectNode h = sn.putObject("hand");
                h.put("raisedAt", s.hand.raisedAt().toString());
                if (s.hand.taskId() == null) h.putNull("taskId");
                else h.put("taskId", s.hand.taskId());
                if (s.hand.text() == null) h.putNull("text");
                else h.put("text", s.hand.text());
            }
            if (s.lastReply == null) sn.putNull("lastReply");
            else sn.put("lastReply", s.lastReply);
            ObjectNode tasks = sn.putObject("tasks");
            s.tasks.forEach((id, t) -> {
                ObjectNode tn = tasks.putObject(id);
                tn.put("status", t.status);
                tn.put("attempts", t.attempts);
                ArrayNode f = tn.putArray("failing");
                t.failing.forEach(f::add);
                tn.put("hintLevel", t.hintLevel);
                tn.put("hard", t.hard);
                tn.put("stuck", t.stuck);
                if (t.updatedAt == null) tn.putNull("updatedAt");
                else tn.put("updatedAt", t.updatedAt.toString());
            });
        }

        ObjectNode rx = st.putObject("reactions");
        for (String k : List.of("lost", "done", "too_fast", "too_slow")) rx.put(k, 0);
        Instant cutoff = now.minus(REACTION_WINDOW);
        for (Reaction r : reactions) {
            if (!r.at().isBefore(cutoff) && rx.has(r.kind())) rx.put(r.kind(), rx.get(r.kind()).asInt() + 1);
        }

        ObjectNode hardNode = st.putObject("hard");
        hard.forEach((task, secs) -> {
            ObjectNode tn = hardNode.putObject(task);
            secs.forEach(tn::put);
        });
        ObjectNode fails = st.putObject("failures");
        failures.forEach((task, tests) -> {
            ObjectNode tn = fails.putObject(task);
            tests.forEach((test, f) -> {
                ObjectNode fn = tn.putObject(test);
                fn.put("fails", f.fails);
                fn.put("students", f.students.size());
            });
        });

        ArrayNode log = st.putArray("aiLog");
        for (AiEntry e : aiLog) {
            ObjectNode en = log.addObject();
            en.put("at", e.at().toString());
            en.put("studentId", e.studentId());
            StudentState s = students.get(e.studentId());
            en.put("name", s == null ? "" : s.name);
            en.put("taskId", e.taskId());
            en.put("mode", e.mode());
            if (e.level() == null) en.putNull("level");
            else en.put("level", e.level());
            en.put("ok", e.ok());
            en.put("note", e.note());
            en.put("question", e.question());
            en.put("sectionId", e.sectionId());
            en.put("text", e.text());
            en.put("followupQuestion", e.followupQuestion());
            en.put("summaryKo", e.summaryKo());
            ArrayNode vf = en.putArray("validatorFailures");
            e.validatorFailures().forEach(vf::add);
        }
        ObjectNode usage = st.putObject("aiUsage");
        usage.put("today", aiToday(now));
        usage.put("limit", aiLimit);
        return st;
    }
}
