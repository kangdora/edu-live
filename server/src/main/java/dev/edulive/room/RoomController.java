package dev.edulive.room;

import dev.edulive.common.ApiException;
import dev.edulive.config.EduProperties;
import dev.edulive.state.RoomStateService;
import dev.edulive.tutor.TutorModel;
import dev.edulive.ws.SessionHub;
import jakarta.servlet.http.HttpServletRequest;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.node.ObjectNode;

/** Room REST API (protocol/README.md 1). */
@RestController
public class RoomController {
    private final RoomService rooms;
    private final RoomStateService states;
    private final SessionHub hub;
    private final TutorModel model;
    private final EduProperties props;

    public RoomController(RoomService rooms, RoomStateService states, SessionHub hub, TutorModel model, EduProperties props) {
        this.rooms = rooms;
        this.states = states;
        this.hub = hub;
        this.model = model;
        this.props = props;
    }

    public record CreateRoom(String title, String courseId, String courseVersion, String ownerName, String passcode) {
    }

    public record Join(String displayName, String seat, String clientVersion, String courseId, String courseVersion) {
    }

    public record AddInstructor(String inviteCode, String name) {
    }

    public record Recover(String recoveryCode) {
    }

    @GetMapping("/api/v1/health")
    public Map<String, Object> health() {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("ok", true);
        m.put("ai", model.available());
        m.put("policy", props.policyName());
        return m;
    }

    @PostMapping("/api/v1/rooms")
    public ResponseEntity<RoomService.Created> create(@RequestBody CreateRoom req, HttpServletRequest http) {
        RoomService.Created c = rooms.create(req.title(), req.courseId(), req.courseVersion(), req.ownerName(),
                req.passcode(), http.getRemoteAddr());
        return ResponseEntity.status(HttpStatus.CREATED).body(c);
    }

    @PostMapping("/api/v1/rooms/{code}/join")
    public RoomService.Joined join(@PathVariable String code, @RequestBody Join req) {
        RoomService.Joined j = rooms.join(code, req.displayName(), req.seat(), req.courseId(), req.courseVersion());
        states.addStudent(Tokens.normalizeCode(code), j.studentId(), req.displayName().strip(),
                req.seat() == null ? "" : req.seat().strip());
        return j;
    }

    @PostMapping("/api/v1/rooms/{code}/instructors")
    public Map<String, String> addInstructor(@PathVariable String code, @RequestBody AddInstructor req) {
        return Map.of("token", rooms.addInstructor(code, req.inviteCode(), req.name()));
    }

    @PostMapping("/api/v1/rooms/{code}/recover")
    public Map<String, String> recover(@PathVariable String code, @RequestBody Recover req) {
        return Map.of("ownerToken", rooms.recover(code, req.recoveryCode()));
    }

    @PostMapping("/api/v1/rooms/{code}/invite")
    public Map<String, String> invite(@PathVariable String code, @RequestHeader(value = "Authorization", required = false) String auth) {
        Principal p = rooms.require(auth, code, true);
        return Map.of("instructorInviteCode", rooms.reissueInvite(p));
    }

    @PostMapping("/api/v1/rooms/{code}/close")
    public ResponseEntity<Void> close(@PathVariable String code, @RequestHeader(value = "Authorization", required = false) String auth) {
        Principal p = rooms.require(auth, code, true);
        rooms.close(p);
        states.markClosed(p.roomCode());
        hub.closeRoom(p.roomCode(), "{\"type\":\"room.closed\"}");
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/api/v1/rooms/{code}/students/{studentId}/code")
    public ObjectNode code(@PathVariable String code, @PathVariable String studentId,
                           @RequestHeader(value = "Authorization", required = false) String auth) {
        Principal p = rooms.require(auth, code, true);
        return states.latestCode(p.roomCode(), studentId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "no_snapshot"));
    }
}
