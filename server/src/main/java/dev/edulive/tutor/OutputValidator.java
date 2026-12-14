package dev.edulive.tutor;

import dev.edulive.pack.CoursePack.Item;
import dev.edulive.pack.TextRules;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Checks Claude's answer before a student sees it (DESIGN-v0.2 5.9). Uses the same tag, spoiler and
 * solution-only-line rules as the course-author checker (check_pack.py), so a hint that passes the checker's
 * rules for hints.yaml also passes here.
 */
public final class OutputValidator {
    private static final Pattern TAG = Pattern.compile("</?[A-Za-z][^>]*>");
    private static final Pattern FENCE = Pattern.compile("```[^\\n]*\\n(.*?)```", Pattern.DOTALL);
    /** Answers may run a little over the length the prompt asks for before they count as too long. */
    private static final double LENGTH_SLACK = 1.5;

    private OutputValidator() {
    }

    /** A failure has a code for the logs and a Korean sentence for the retry prompt. */
    public record Failure(String code, String detail) {
    }

    public static List<Failure> check(TutorReply r, String mode, Integer level, Item item, List<String> theoryTitles) {
        List<Failure> out = new ArrayList<>();
        if (r == null || r.text() == null || r.text().isBlank()) {
            out.add(new Failure("format", "text가 비어 있다"));
            return out;
        }
        String text = r.text();
        String follow = r.followupQuestion() == null ? "" : r.followupQuestion();
        String both = text + "\n" + follow;
        String key = PromptBuilder.limitKey(mode, level);
        int limit = PromptBuilder.LIMITS.get(key);
        if (text.length() > limit * LENGTH_SLACK) {
            out.add(new Failure("too_long", "text가 " + limit + "자를 훨씬 넘는다(" + text.length() + "자)"));
        }

        if ("hint1".equals(key)) {
            if (both.contains("```") || both.contains("`") || TAG.matcher(both).find()) {
                out.add(new Failure("l1_code", "1단계 힌트에 코드나 꺾쇠 태그 표기가 있다"));
            }
            for (String line : both.split("\n")) {
                if (line.contains("{") || line.contains(";")) {
                    out.add(new Failure("l1_code", "1단계 힌트에 중괄호나 세미콜론이 든 줄이 있다"));
                    break;
                }
            }
            String free = unquoteTitles(both, theoryTitles);
            for (String s : item.spoilers()) {
                if (wordIn(s, free)) out.add(new Failure("l1_spoiler", "쓰면 안 되는 낱말 '" + s + "'을(를) 썼다"));
            }
        }
        if ("hint2".equals(key)) {
            Matcher m = FENCE.matcher(text);
            while (m.find()) {
                String code = m.group(1);
                long lines = code.lines().filter(l -> !l.isBlank()).count();
                if (lines > 3) out.add(new Failure("l2_code_lines", "코드 블록이 " + lines + "줄이다(3줄까지)"));
                if (!code.contains("___")) out.add(new Failure("l2_no_blank", "코드 블록에 빈칸 ___이 없다"));
            }
        }
        if ("concept".equals(key) || "reexplain".equals(key)) {
            Matcher m = FENCE.matcher(text);
            while (m.find()) {
                for (String s : item.spoilers()) {
                    if (wordIn(s, m.group(1))) {
                        out.add(new Failure("example_spoiler", "예시 코드에 쓰면 안 되는 낱말 '" + s + "'을(를) 썼다"));
                    }
                }
            }
        }
        // every mode: no line that only the solution has (format.md 1.3)
        String normalized = TextRules.normalize(both);
        Set<String> leaked = new LinkedHashSet<>();
        for (String s : item.solutionOnlyLines()) {
            if (TextRules.leaks(s, normalized)) leaked.add(s);
        }
        for (String s : leaked) out.add(new Failure("answer_line", "정답 코드 줄을 그대로 썼다: " + s));
        return out;
    }

    /** check_pack.py word_in: a whole-word, case-insensitive match. */
    static boolean wordIn(String word, String text) {
        Pattern p = Pattern.compile("(?<!\\w)" + Pattern.quote(word.toLowerCase(Locale.ROOT)) + "(?!\\w)",
                Pattern.UNICODE_CHARACTER_CLASS);
        return p.matcher(text.toLowerCase(Locale.ROOT)).find();
    }

    /** Quoted theory section titles are references, not spoilers (hints.md 3). */
    static String unquoteTitles(String text, List<String> titles) {
        String out = text;
        for (String t : titles) {
            out = out.replace("“" + t + "”", "").replace("\"" + t + "\"", "");
        }
        return out;
    }

    public static String retryNote(List<Failure> failures) {
        StringBuilder sb = new StringBuilder("\n\n앞 답이 다음 규칙을 어겼다. 같은 도움을 규칙에 맞게 다시 써라.\n");
        for (Failure f : failures) sb.append("- ").append(f.detail()).append('\n');
        return sb.toString();
    }
}
