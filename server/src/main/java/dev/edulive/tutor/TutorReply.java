package dev.edulive.tutor;

import com.fasterxml.jackson.annotation.JsonPropertyDescription;

/** What Claude must return (structured output, DESIGN-v0.2 5.7). summaryKo goes to the dashboard only. */
public record TutorReply(
        @JsonPropertyDescription("Text the student reads, in the student's language")
        String text,
        @JsonPropertyDescription("One question the student can check by themselves, in the student's language; empty string if none")
        String followupQuestion,
        @JsonPropertyDescription("One line in Korean for the instructor: what this answer pointed the student to")
        String summaryKo) {
}
