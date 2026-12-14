package dev.edulive.pack;

import dev.edulive.common.ApiException;
import dev.edulive.room.RoomService;
import jakarta.servlet.http.HttpServletRequest;
import java.io.IOException;
import java.io.InputStream;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

/** Course pack upload (DESIGN-v0.2 8.3, protocol/README.md 1). */
@RestController
public class PackController {
    private final PackService packs;
    private final RoomService rooms;

    public PackController(PackService packs, RoomService rooms) {
        this.packs = packs;
        this.rooms = rooms;
    }

    @GetMapping("/api/v1/packs/{courseId}/{version}")
    public Map<String, String> get(@PathVariable String courseId, @PathVariable String version) {
        if (!packs.exists(courseId, version)) throw new ApiException(HttpStatus.NOT_FOUND, "pack_not_found");
        return Map.of("courseId", courseId, "version", version);
    }

    @PostMapping("/api/v1/packs")
    public ResponseEntity<PackService.Stored> upload(@RequestParam("pack") MultipartFile pack,
                                                     @RequestParam(value = "passcode", required = false) String passcode,
                                                     HttpServletRequest http) throws IOException {
        rooms.checkTeam(passcode, http.getRemoteAddr());
        try (InputStream in = pack.getInputStream()) {
            PackService.Stored s = packs.store(in);
            return ResponseEntity.status(s.created() ? HttpStatus.CREATED : HttpStatus.OK).body(s);
        }
    }
}
