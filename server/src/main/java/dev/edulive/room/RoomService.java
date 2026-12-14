package dev.edulive.room;

import dev.edulive.common.ApiException;
import dev.edulive.config.EduProperties;
import dev.edulive.pack.PackService;
import java.security.MessageDigest;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import tools.jackson.databind.ObjectMapper;

/** Rooms and their tokens (DESIGN.md 15.2, DESIGN-M2-access.md). */
@Service
public class RoomService {
    private static final int OPEN_ROOMS_PER_IP_PER_HOUR = 5;

    private final RoomRepository repo;
    private final PackService packs;
    private final EduProperties props;
    private final ObjectMapper mapper;
    private final Map<String, Deque<Instant>> createdByIp = new ConcurrentHashMap<>();

    public RoomService(RoomRepository repo, PackService packs, EduProperties props, ObjectMapper mapper) {
        this.repo = repo;
        this.packs = packs;
        this.props = props;
        this.mapper = mapper;
    }

    public record Created(String code, String ownerToken, String recoveryCode, String instructorInviteCode, boolean aiEnabled) {
    }

    public record Joined(String studentId, String token, String title, boolean courseMatches, Map<String, Boolean> aiModes) {
    }

    /** Team permission: the passcode under the passcode policy, a per-IP limit under the open policy. */
    public void checkTeam(String passcode, String clientIp) {
        if (props.openPolicy()) {
            Deque<Instant> q = createdByIp.computeIfAbsent(clientIp == null ? "?" : clientIp, k -> new ArrayDeque<>());
            synchronized (q) {
                Instant cutoff = Instant.now().minus(Duration.ofHours(1));
                while (!q.isEmpty() && q.peekFirst().isBefore(cutoff)) q.pollFirst();
                if (q.size() >= OPEN_ROOMS_PER_IP_PER_HOUR) {
                    throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "rate");
                }
            }
            return;
        }
        String expected = props.roomCreatePasscode();
        if (expected == null || expected.isBlank()) {
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "passcode_not_set")
                    .with("detail", "ROOM_CREATE_PASSCODE is empty on the server");
        }
        if (passcode == null || !MessageDigest.isEqual(passcode.getBytes(StandardCharsets.UTF_8),
                expected.getBytes(StandardCharsets.UTF_8))) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "passcode");
        }
    }

    public Created create(String title, String courseId, String courseVersion, String ownerName, String passcode,
                          String clientIp) {
        checkTeam(passcode, clientIp);
        if (title == null || title.isBlank() || ownerName == null || ownerName.isBlank()) {
            throw ApiException.badRequest("title and ownerName are required");
        }
        if (!packs.exists(courseId, courseVersion)) {
            throw new ApiException(HttpStatus.NOT_FOUND, "pack_not_found");
        }
        String code;
        do {
            code = Tokens.newCode(6);
        } while (repo.roomExists(code));
        String ownerToken = Tokens.newToken();
        String recovery = Tokens.newTypedCode(3);
        String invite = Tokens.newTypedCode(2);
        boolean aiEnabled = !props.openPolicy() || props.aiForOpenRooms();
        Room room = new Room(code, title.strip(), courseId, courseVersion, props.policyName(), aiEnabled,
                mapper.writeValueAsString(AiModes.allOn()), ownerName.strip(),
                Tokens.hash(Tokens.normalizeCode(recovery)), Tokens.hash(Tokens.normalizeCode(invite)),
                null, null, null);
        repo.insertRoom(room);
        repo.insertToken(Tokens.hash(ownerToken), code, "owner", "owner", ownerName.strip());
        if (props.openPolicy()) {
            Deque<Instant> q = createdByIp.computeIfAbsent(clientIp == null ? "?" : clientIp, k -> new ArrayDeque<>());
            synchronized (q) {
                q.addLast(Instant.now());
            }
        }
        return new Created(code, ownerToken, recovery, invite, aiEnabled);
    }

    public Room openRoom(String code) {
        Room room = repo.findRoom(Tokens.normalizeCode(code))
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "room_not_found"));
        if (room.closed()) throw new ApiException(HttpStatus.GONE, "room_closed");
        return room;
    }

    public Optional<Room> find(String code) {
        return repo.findRoom(code);
    }

    public Joined join(String code, String displayName, String seat, String courseId, String courseVersion) {
        Room room = openRoom(code);
        String name = displayName == null ? "" : displayName.strip();
        if (name.isEmpty() || name.length() > 40) throw ApiException.badRequest("displayName must be 1-40 characters");
        String s = seat == null ? "" : seat.strip();
        if (s.length() > 10) throw ApiException.badRequest("seat must be at most 10 characters");
        String studentId = Tokens.newId("s_");
        String token = Tokens.newToken();
        repo.insertStudent(studentId, room.code(), name, s);
        repo.insertToken(Tokens.hash(token), room.code(), "student", studentId, name);
        repo.touch(room.code());
        boolean matches = room.courseId().equals(courseId) && room.courseVersion().equals(courseVersion);
        return new Joined(studentId, token, room.title(), matches, aiModes(room));
    }

    public String addInstructor(String code, String inviteCode, String name) {
        Room room = openRoom(code);
        if (room.inviteHash() == null || !room.inviteHash().equals(Tokens.hash(Tokens.normalizeCode(inviteCode)))) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "invite");
        }
        String n = name == null || name.isBlank() ? "강사" : name.strip();
        String token = Tokens.newToken();
        repo.insertToken(Tokens.hash(token), room.code(), "instructor", Tokens.newId("i_"), n);
        return token;
    }

    public String recover(String code, String recoveryCode) {
        Room room = openRoom(code);
        if (!room.recoveryHash().equals(Tokens.hash(Tokens.normalizeCode(recoveryCode)))) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "recovery");
        }
        String token = Tokens.newToken();
        repo.insertToken(Tokens.hash(token), room.code(), "owner", "owner", room.ownerName());
        return token;
    }

    public String reissueInvite(Principal owner) {
        if (!owner.isOwner()) throw ApiException.forbidden();
        String invite = Tokens.newTypedCode(2);
        repo.updateInviteHash(owner.roomCode(), Tokens.hash(Tokens.normalizeCode(invite)));
        return invite;
    }

    public void close(Principal owner) {
        if (!owner.isOwner()) throw ApiException.forbidden();
        repo.close(owner.roomCode());
    }

    /** The principal of a token, if the token exists, is not revoked and its room is open. */
    public Optional<Principal> authenticate(String token) {
        if (token == null || token.isBlank()) return Optional.empty();
        return repo.findToken(Tokens.hash(token.strip()))
                .filter(t -> t.revokedAt() == null)
                .filter(t -> repo.findRoom(t.roomCode()).map(r -> !r.closed()).orElse(false))
                .map(t -> new Principal(t.role(), t.roomCode(), t.subject(), t.name()));
    }

    /** For REST: the bearer token's principal, which must be in the given room and (if asked) an instructor. */
    public Principal require(String authorization, String code, boolean instructor) {
        String token = authorization != null && authorization.startsWith("Bearer ") ? authorization.substring(7) : null;
        Principal p = authenticate(token).orElseThrow(ApiException::unauthorized);
        if (code != null && !p.roomCode().equals(Tokens.normalizeCode(code))) throw ApiException.forbidden();
        if (instructor && !p.isInstructor()) throw ApiException.forbidden();
        return p;
    }

    public Map<String, Boolean> aiModes(Room room) {
        return AiModes.parse(mapper, room.aiModesJson());
    }

    public Map<String, Boolean> setAiModes(String code, Map<String, Boolean> modes) {
        Map<String, Boolean> m = new LinkedHashMap<>(modes);
        repo.updateAiModes(code, mapper.writeValueAsString(m));
        return m;
    }

    public void touch(String code) {
        repo.touch(code);
    }

    public List<RoomRepository.StudentRow> students(String code) {
        return repo.students(code);
    }

    public List<String> closeIdle() {
        return repo.closeIdle(props.roomIdleHours());
    }
}
