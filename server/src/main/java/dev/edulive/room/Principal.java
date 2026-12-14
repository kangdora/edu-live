package dev.edulive.room;

/** Who a token belongs to. subject is the student id for students, an instructor id otherwise. */
public record Principal(String role, String roomCode, String subject, String name) {
    public boolean isStudent() {
        return "student".equals(role);
    }

    public boolean isOwner() {
        return "owner".equals(role);
    }

    public boolean isInstructor() {
        return "owner".equals(role) || "instructor".equals(role);
    }
}
