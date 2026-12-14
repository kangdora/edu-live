package dev.edulive.state;

import java.util.Map;

/**
 * The signals CSV for revising the material (DESIGN-v0.2 6.5). Same columns as the extension's per-PC export, and
 * one block of rows per student, so it reads like the concatenation of every PC's file. AI rows are per task and
 * mode: answered and validation_failed counts.
 */
public final class SignalsCsv {
    private SignalsCsv() {
    }

    static String build(RoomState s) {
        StringBuilder sb = new StringBuilder("﻿course,version,item,target,signal,value\n");
        for (RoomState.StudentState st : s.students.values()) {
            for (Map.Entry<String, RoomState.TaskState> e : st.tasks.entrySet()) {
                String item = e.getKey();
                RoomState.TaskState t = e.getValue();
                t.hardBySection.forEach((sec, n) -> row(sb, s, item, sec, "hard", n));
                row(sb, s, item, "", "status_" + t.status, 1);
                if (t.attempts > 0) row(sb, s, item, "", "attempts", t.attempts);
                if (t.attempts > 0 || t.hintLevel > 0) row(sb, s, item, "", "max_hint", t.hintLevel);
                t.testFails.forEach((test, n) -> row(sb, s, item, test, "test_fail", n));
            }
        }
        java.util.Map<String, int[]> ai = new java.util.LinkedHashMap<>();
        for (RoomState.AiEntry a : s.aiLog) {
            int[] c = ai.computeIfAbsent(a.taskId() + "\u0000" + a.mode(), k -> new int[2]);
            c[0]++;
            if (!a.ok()) c[1]++;
        }
        ai.forEach((k, c) -> {
            String[] parts = k.split("\u0000", 2);
            row(sb, s, parts[0], parts[1], "ai_answered", c[0]);
            row(sb, s, parts[0], parts[1], "ai_validation_failed", c[1]);
        });
        return sb.toString();
    }

    private static void row(StringBuilder sb, RoomState s, String item, String target, String signal, int value) {
        sb.append(cell(s.courseId)).append(',').append(cell(s.courseVersion)).append(',').append(cell(item)).append(',')
                .append(cell(target)).append(',').append(signal).append(',').append(value).append('\n');
    }

    private static String cell(String v) {
        if (v == null) return "";
        return v.contains(",") || v.contains("\"") || v.contains("\n") ? "\"" + v.replace("\"", "\"\"") + "\"" : v;
    }

    public static String of(RoomStateService states, String code) {
        return states.read(code, SignalsCsv::build);
    }
}
