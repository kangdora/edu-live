package dev.edulive.tutor;

import dev.edulive.common.ApiException;
import dev.edulive.config.EduProperties;
import dev.edulive.event.EventService;
import dev.edulive.pack.CoursePack;
import dev.edulive.pack.CoursePack.Item;
import dev.edulive.pack.PackService;
import dev.edulive.room.Principal;
import dev.edulive.room.Room;
import dev.edulive.room.RoomService;
import dev.edulive.state.RoomStateService;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.OptionalLong;
import java.util.Set;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

/** POST /api/v1/tutor (DESIGN-v0.2 5.6): switches, order, limits, prompt, Claude, validation, one retry, logging. */
@Service
public class TutorService {
    private static final Logger log = LoggerFactory.getLogger(TutorService.class);
    static final Set<String> MODES = Set.of("hint", "error", "reexplain", "concept", "review");

    private final RoomService rooms;
    private final PackService packs;
    private final RoomStateService states;
    private final EventService events;
    private final TutorModel model;
    private final RateLimiter limiter;
    private final EduProperties props;
    private final ObjectMapper mapper;

    public TutorService(RoomService rooms, PackService packs, RoomStateService states, EventService events,
                        TutorModel model, RateLimiter limiter, EduProperties props, ObjectMapper mapper) {
        this.rooms = rooms;
        this.packs = packs;
        this.states = states;
        this.events = events;
        this.model = model;
        this.limiter = limiter;
        this.props = props;
        this.mapper = mapper;
    }

    public record Answer(String text, String followupQuestion) {
    }

    public Answer handle(Principal p, TutorRequest req) {
        if (!p.isStudent()) throw ApiException.forbidden();
        Room room = rooms.openRoom(p.roomCode());
        String mode = req.mode();
        if (mode == null || !MODES.contains(mode)) throw ApiException.badRequest("unknown mode");
        Integer level = "hint".equals(mode) ? req.level() : null;
        if ("hint".equals(mode) && (level == null || level < 1 || level > 2)) {
            throw ApiException.badRequest("hint level must be 1 or 2 (level 3 is type-along data, not AI)");
        }
        CoursePack pack = packs.load(room.courseId(), room.courseVersion());
        Item item = pack.item(req.taskId() == null ? "" : req.taskId())
                .orElseThrow(() -> ApiException.badRequest("unknown taskId"));

        Map<String, Boolean> modes = rooms.aiModes(room);
        if (!model.available() || !room.aiEnabled() || !Boolean.TRUE.equals(modes.get(mode))) {
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "ai_off").with("mode", mode);
        }

        RoomStateService.TaskView task = states.task(p.roomCode(), p.subject(), item.id());
        switch (mode) {
            case "hint", "error", "review" -> {
                if (!item.exercise()) throw ApiException.badRequest("not an exercise");
            }
            case "reexplain" -> {
                if (req.sectionId() == null || item.section(req.sectionId()).isEmpty()) {
                    throw ApiException.badRequest("unknown sectionId");
                }
            }
            case "concept" -> {
                if (req.question() == null || req.question().isBlank() || req.question().length() > 300) {
                    throw ApiException.badRequest("question must be 1-300 characters");
                }
            }
            default -> {
            }
        }
        // 5.4: the server re-checks only the order of steps
        if ("hint".equals(mode) && level == 2 && task.hintLevel() < 1) {
            throw new ApiException(HttpStatus.CONFLICT, "order");
        }
        if ("review".equals(mode) && !"passed".equals(task.status())) {
            throw new ApiException(HttpStatus.CONFLICT, "order");
        }
        if ("error".equals(mode) && req.errorsOrEmpty().isEmpty()) {
            throw ApiException.badRequest("error mode needs check.errors");
        }

        Instant now = Instant.now();
        int limit = props.tutor().roomDailyLimit();
        if (states.aiToday(p.roomCode()) >= limit) {
            long untilMidnight = java.time.Duration.between(now,
                    LocalDate.now(ZoneOffset.UTC).plusDays(1).atStartOfDay().toInstant(ZoneOffset.UTC)).toSeconds();
            throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "rate").with("retryAfterSec", untilMidnight);
        }
        String callKey = p.roomCode() + "|" + p.subject() + "|" + item.id() + "|" + mode + "|" + (level == null ? "" : level);
        OptionalLong wait = limiter.acquire(p.roomCode() + "|" + p.subject(), callKey, now);
        if (wait.isPresent()) {
            throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "rate").with("retryAfterSec", wait.getAsLong());
        }

        PromptBuilder.Prompt prompt = PromptBuilder.build(pack, item, req);
        List<String> theory = pack.theoryTitlesBefore(item);
        String modelId = props.tutor().modelSmart();
        long started = System.currentTimeMillis();
        List<String> failureCodes = new ArrayList<>();
        TutorModel.Reply last = null;
        String user = prompt.user();
        for (int attempt = 0; attempt < 2; attempt++) {
            TutorModel.Reply reply;
            try {
                reply = model.complete(modelId, prompt.system(), user);
            } catch (TutorModel.ModelException e) {
                log.warn("tutor model failed for {} {}: {}", item.id(), mode, e.getMessage());
                failureCodes.add("model_error");
                record(p, req, item, level, false, null, failureCodes, last, started);
                throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "ai_error").with("mode", mode);
            }
            last = reply;
            List<OutputValidator.Failure> failures = reply.reply() == null
                    ? List.of(new OutputValidator.Failure("refusal", "답을 거절했다"))
                    : OutputValidator.check(reply.reply(), mode, level, item, theory);
            if (failures.isEmpty()) {
                record(p, req, item, level, true, reply.reply(), failureCodes, reply, started);
                String follow = reply.reply().followupQuestion();
                return new Answer(reply.reply().text().strip(), follow == null || follow.isBlank() ? null : follow.strip());
            }
            failures.forEach(f -> failureCodes.add(f.code()));
            if (reply.reply() == null) break;  // a refusal is not retried with the same material
            user = prompt.user() + OutputValidator.retryNote(failures);
        }
        record(p, req, item, level, false, last == null ? null : last.reply(), failureCodes, last, started);
        throw new ApiException(HttpStatus.UNPROCESSABLE_CONTENT, "validation_failed");
    }

    /** ai.answered (DESIGN-v0.2 7.2): stored by the server, shown in the dashboard's AI log. No request body is kept. */
    private void record(Principal p, TutorRequest req, Item item, Integer level, boolean ok, TutorReply reply,
                        List<String> failures, TutorModel.Reply meta, long started) {
        ObjectNode ev = mapper.createObjectNode();
        ev.put("taskId", item.id());
        ev.put("mode", req.mode());
        if (level != null) ev.put("level", level);
        ev.put("requestId", req.requestId());
        ev.put("ok", ok);
        if (req.note() != null) ev.put("note", req.note());
        if ("concept".equals(req.mode()) && req.question() != null) ev.put("question", req.question());
        if ("reexplain".equals(req.mode())) ev.put("sectionId", req.sectionId());
        if (reply != null) {
            ev.put("text", reply.text());
            ev.put("followupQuestion", reply.followupQuestion());
            ev.put("summaryKo", reply.summaryKo());
        }
        ArrayNode vf = ev.putArray("validatorFailures");
        failures.forEach(vf::add);
        if (meta != null) {
            ev.put("model", meta.model());
            ev.put("inputTokens", meta.inputTokens());
            ev.put("outputTokens", meta.outputTokens());
            ev.put("cacheReadTokens", meta.cacheReadTokens());
        }
        ev.put("latencyMs", System.currentTimeMillis() - started);
        events.record(p.roomCode(), p.subject(), "ai.answered", ev);
    }
}
