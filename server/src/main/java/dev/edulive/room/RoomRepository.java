package dev.edulive.room;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class RoomRepository {
    private final JdbcTemplate jdbc;

    public RoomRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public record TokenRow(String roomCode, String role, String subject, String name, Instant revokedAt) {
    }

    public record StudentRow(String id, String roomCode, String displayName, String seat, Instant joinedAt) {
    }

    public void insertRoom(Room r) {
        jdbc.update("""
                insert into rooms (code, title, course_id, course_version, policy, ai_enabled, ai_modes, owner_name,
                                   recovery_hash, invite_hash)
                values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                r.code(), r.title(), r.courseId(), r.courseVersion(), r.policy(), r.aiEnabled(), r.aiModesJson(),
                r.ownerName(), r.recoveryHash(), r.inviteHash());
    }

    public boolean roomExists(String code) {
        Integer n = jdbc.queryForObject("select count(*) from rooms where code = ?", Integer.class, code);
        return n != null && n > 0;
    }

    public Optional<Room> findRoom(String code) {
        return jdbc.query("select * from rooms where code = ?", this::room, code).stream().findFirst();
    }

    public void touch(String code) {
        jdbc.update("update rooms set last_activity_at = now() where code = ? and closed_at is null", code);
    }

    public void close(String code) {
        jdbc.update("update rooms set closed_at = now() where code = ? and closed_at is null", code);
    }

    /** Closes rooms idle for longer than the given hours and returns their codes. */
    public List<String> closeIdle(int hours) {
        return jdbc.queryForList("""
                update rooms set closed_at = now()
                where closed_at is null and last_activity_at < now() - make_interval(hours => ?)
                returning code""", String.class, hours);
    }

    public void updateAiModes(String code, String json) {
        jdbc.update("update rooms set ai_modes = ? where code = ?", json, code);
    }

    public void updateInviteHash(String code, String hash) {
        jdbc.update("update rooms set invite_hash = ? where code = ?", hash, code);
    }

    public void insertToken(String hash, String roomCode, String role, String subject, String name) {
        jdbc.update("insert into tokens (hash, room_code, role, subject, name) values (?, ?, ?, ?, ?)",
                hash, roomCode, role, subject, name);
    }

    public Optional<TokenRow> findToken(String hash) {
        return jdbc.query("select room_code, role, subject, name, revoked_at from tokens where hash = ?",
                (rs, i) -> new TokenRow(rs.getString(1), rs.getString(2), rs.getString(3), rs.getString(4),
                        instant(rs.getTimestamp(5))), hash).stream().findFirst();
    }

    public void insertStudent(String id, String roomCode, String name, String seat) {
        jdbc.update("insert into students (id, room_code, display_name, seat) values (?, ?, ?, ?)",
                id, roomCode, name, seat);
    }

    public List<StudentRow> students(String roomCode) {
        return jdbc.query("select id, room_code, display_name, seat, joined_at from students where room_code = ? order by joined_at",
                (rs, i) -> new StudentRow(rs.getString(1), rs.getString(2), rs.getString(3), rs.getString(4),
                        instant(rs.getTimestamp(5))), roomCode);
    }

    private Room room(ResultSet rs, int i) throws SQLException {
        return new Room(rs.getString("code"), rs.getString("title"), rs.getString("course_id"),
                rs.getString("course_version"), rs.getString("policy"), rs.getBoolean("ai_enabled"),
                rs.getString("ai_modes"), rs.getString("owner_name"), rs.getString("recovery_hash"),
                rs.getString("invite_hash"), instant(rs.getTimestamp("created_at")),
                instant(rs.getTimestamp("last_activity_at")), instant(rs.getTimestamp("closed_at")));
    }

    private static Instant instant(Timestamp t) {
        return t == null ? null : t.toInstant();
    }
}
