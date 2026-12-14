package dev.edulive.room;

import dev.edulive.config.EduProperties;
import dev.edulive.event.EventStore;
import dev.edulive.state.RoomStateService;
import dev.edulive.ws.SessionHub;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** Closes idle rooms (ROOM_IDLE_HOURS) and deletes events of rooms closed long ago (EVENT_RETENTION_DAYS). */
@Component
public class RoomJanitor {
    private static final Logger log = LoggerFactory.getLogger(RoomJanitor.class);

    private final RoomService rooms;
    private final RoomStateService states;
    private final SessionHub hub;
    private final EventStore events;
    private final EduProperties props;

    public RoomJanitor(RoomService rooms, RoomStateService states, SessionHub hub, EventStore events, EduProperties props) {
        this.rooms = rooms;
        this.states = states;
        this.hub = hub;
        this.events = events;
        this.props = props;
    }

    @Scheduled(fixedDelay = 10 * 60 * 1000L, initialDelay = 60 * 1000L)
    public void sweep() {
        for (String code : rooms.closeIdle()) {
            log.info("room {} closed after {} idle hours", code, props.roomIdleHours());
            states.markClosed(code);
            hub.closeRoom(code, "{\"type\":\"room.closed\"}");
        }
        int n = events.deleteForRoomsClosedBefore(props.eventRetentionDays());
        if (n > 0) log.info("deleted {} events of rooms closed over {} days ago", n, props.eventRetentionDays());
    }
}
