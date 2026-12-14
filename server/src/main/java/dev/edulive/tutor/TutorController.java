package dev.edulive.tutor;

import dev.edulive.room.Principal;
import dev.edulive.room.RoomService;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class TutorController {
    private final RoomService rooms;
    private final TutorService tutor;

    public TutorController(RoomService rooms, TutorService tutor) {
        this.rooms = rooms;
        this.tutor = tutor;
    }

    @PostMapping("/api/v1/tutor")
    public TutorService.Answer ask(@RequestHeader(value = "Authorization", required = false) String auth,
                                   @RequestBody TutorRequest req) {
        Principal p = rooms.require(auth, null, false);
        return tutor.handle(p, req);
    }
}
