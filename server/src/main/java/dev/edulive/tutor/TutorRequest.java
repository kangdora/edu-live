package dev.edulive.tutor;

import java.util.List;

/** POST /api/v1/tutor body (protocol/README.md 3, DESIGN-v0.2 5.7). */
public record TutorRequest(
        String requestId,
        String taskId,
        String mode,
        Integer level,
        String sectionId,
        String question,
        String note,
        List<FileEntry> files,
        Check check,
        List<String> console) {

    public record FileEntry(String path, String content) {
    }

    public record Check(List<String> failing, List<ErrorEntry> errors) {
    }

    public record ErrorEntry(String message, String file, Integer line) {
    }

    public List<FileEntry> filesOrEmpty() {
        return files == null ? List.of() : files;
    }

    public List<String> failingOrEmpty() {
        return check == null || check.failing() == null ? List.of() : check.failing();
    }

    public List<ErrorEntry> errorsOrEmpty() {
        return check == null || check.errors() == null ? List.of() : check.errors();
    }

    public List<String> consoleOrEmpty() {
        return console == null ? List.of() : console;
    }
}
