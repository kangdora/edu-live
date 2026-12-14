package dev.edulive.signals;

import dev.edulive.room.Principal;
import dev.edulive.room.RoomService;
import dev.edulive.state.RoomStateService;
import dev.edulive.state.SignalsCsv;
import java.nio.charset.StandardCharsets;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class SignalsController {
    private final RoomService rooms;
    private final RoomStateService states;

    public SignalsController(RoomService rooms, RoomStateService states) {
        this.rooms = rooms;
        this.states = states;
    }

    @GetMapping("/api/v1/rooms/{code}/signals.csv")
    public ResponseEntity<byte[]> csv(@PathVariable String code,
                                      @RequestHeader(value = "Authorization", required = false) String auth) {
        Principal p = rooms.require(auth, code, true);
        byte[] body = SignalsCsv.of(states, p.roomCode()).getBytes(StandardCharsets.UTF_8);
        return ResponseEntity.ok()
                .contentType(new MediaType("text", "csv", StandardCharsets.UTF_8))
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"signals-" + p.roomCode() + ".csv\"")
                .body(body);
    }
}
