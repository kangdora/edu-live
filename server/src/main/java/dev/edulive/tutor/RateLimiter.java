package dev.edulive.tutor;

import dev.edulive.config.EduProperties;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.HashMap;
import java.util.Map;
import java.util.OptionalLong;
import org.springframework.stereotype.Component;

/** Per-student cooldown and per student × task × mode × level window (DESIGN-v0.2 5.10). In memory. */
@Component
public class RateLimiter {
    private final EduProperties props;
    private final Map<String, Instant> lastCall = new HashMap<>();
    private final Map<String, Deque<Instant>> windows = new HashMap<>();

    public RateLimiter(EduProperties props) {
        this.props = props;
    }

    /** Empty and counts the call if allowed; otherwise the seconds to wait. */
    public synchronized OptionalLong acquire(String studentKey, String callKey, Instant now) {
        Duration cooldown = Duration.ofSeconds(props.tutor().cooldownSec());
        Instant last = lastCall.get(studentKey);
        if (last != null && last.plus(cooldown).isAfter(now)) {
            return OptionalLong.of(Math.max(1, Duration.between(now, last.plus(cooldown)).toSeconds() + 1));
        }
        Duration window = Duration.ofMinutes(props.tutor().perTaskWindowMin());
        Deque<Instant> q = windows.computeIfAbsent(callKey, k -> new ArrayDeque<>());
        while (!q.isEmpty() && q.peekFirst().plus(window).isBefore(now)) q.pollFirst();
        if (q.size() >= props.tutor().perTaskLimit()) {
            return OptionalLong.of(Math.max(1, Duration.between(now, q.peekFirst().plus(window)).toSeconds() + 1));
        }
        lastCall.put(studentKey, now);
        q.addLast(now);
        return OptionalLong.empty();
    }
}
