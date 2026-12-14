package dev.edulive.room;

import java.time.Instant;

public record Room(
        String code,
        String title,
        String courseId,
        String courseVersion,
        String policy,
        boolean aiEnabled,
        String aiModesJson,
        String ownerName,
        String recoveryHash,
        String inviteHash,
        Instant createdAt,
        Instant lastActivityAt,
        Instant closedAt) {

    public boolean closed() {
        return closedAt != null;
    }
}
