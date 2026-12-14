package dev.edulive.event;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

/** The append-only event log (DESIGN.md 15.4). */
@Repository
public class EventStore {
    private final JdbcTemplate jdbc;

    public EventStore(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public record StoredEvent(UUID id, String roomCode, String studentId, String type, Instant ts, String payload) {
    }

    /** Stores an event; false if an event with this id was already stored (a resend). */
    public boolean insert(UUID id, String roomCode, String studentId, String type, Instant ts, String payloadJson) {
        int n = jdbc.update("""
                insert into events (id, room_code, student_id, type, ts, payload)
                values (?, ?, ?, ?, ?, cast(? as jsonb)) on conflict (id) do nothing""",
                id, roomCode, studentId, type, Timestamp.from(ts), payloadJson);
        return n > 0;
    }

    public List<StoredEvent> forRoom(String roomCode) {
        return jdbc.query("select id, room_code, student_id, type, ts, payload::text from events where room_code = ? order by seq",
                (rs, i) -> new StoredEvent(rs.getObject(1, UUID.class), rs.getString(2), rs.getString(3), rs.getString(4),
                        rs.getTimestamp(5).toInstant(), rs.getString(6)), roomCode);
    }

    /** Events of rooms closed more than the given days ago (DESIGN.md 15.4 retention). */
    public int deleteForRoomsClosedBefore(int days) {
        return jdbc.update("""
                delete from events where room_code in
                  (select code from rooms where closed_at is not null and closed_at < now() - make_interval(days => ?))""", days);
    }
}
