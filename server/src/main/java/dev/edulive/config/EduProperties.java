package dev.edulive.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

/** Server settings, bound from application.yml, which reads the environment and ../.env (see .env.example). */
@ConfigurationProperties(prefix = "edu")
public record EduProperties(
        String roomCreatePolicy,
        String roomCreatePasscode,
        boolean aiForOpenRooms,
        int roomIdleHours,
        String dataDir,
        int eventRetentionDays,
        Tutor tutor) {

    public record Tutor(
            String apiKey,
            String modelSmart,
            String modelFast,
            String effort,
            int cooldownSec,
            int perTaskLimit,
            int perTaskWindowMin,
            int roomDailyLimit,
            int timeoutSec) {
    }

    /** "open" lets anyone create rooms (LAN mode); anything else means the team passcode is required. */
    public boolean openPolicy() {
        return "open".equalsIgnoreCase(roomCreatePolicy);
    }

    public String policyName() {
        return openPolicy() ? "open" : "passcode";
    }
}
