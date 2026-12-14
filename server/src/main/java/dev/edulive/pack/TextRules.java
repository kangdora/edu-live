package dev.edulive.pack;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Text rules shared with the extension and the course-author checkers: section ids, test extraction and the
 * "solution-only line" leak rule (format.md 1.3, check_pack.py answer_line/leaks).
 */
public final class TextRules {
    private static final Pattern CSS_DECL = Pattern.compile("^[a-z-]+ ?: ?[^;{}:]+;$", Pattern.CASE_INSENSITIVE);
    private static final Pattern TEST = Pattern.compile("\\btest\\(\\s*(['\"])([^'\"]+)\\1\\s*,\\s*(['\"])((?:(?!\\3).)+)\\3");
    private static final Pattern LINK = Pattern.compile("!?\\[([^\\]]*)\\]\\([^)]*\\)");
    private static final Pattern WS = Pattern.compile("\\s+");

    private TextRules() {
    }

    public static String normalize(String s) {
        return WS.matcher(s).replaceAll(" ").strip();
    }

    /** A normalized solution line counts if it is at least 12 characters long or is one CSS declaration. */
    public static boolean isAnswerLine(String normalized) {
        return normalized.length() >= 12 || CSS_DECL.matcher(normalized).matches();
    }

    /** Does solution-only line s appear in (normalized) text? A match that starts mid-word does not count. */
    public static boolean leaks(String s, String text) {
        if (s.isEmpty()) return false;
        if (!Character.isLetterOrDigit(s.charAt(0)) && s.charAt(0) != '_' && s.charAt(0) != '-') {
            return text.contains(s);
        }
        Pattern p = Pattern.compile("(?<![\\w-])" + Pattern.quote(s), Pattern.UNICODE_CHARACTER_CLASS);
        return p.matcher(text).find();
    }

    /** Lines of the solution files that no start file has, normalized, which count as answers. */
    public static List<String> solutionOnlyLines(Map<String, String> start, Map<String, String> solution) {
        Set<String> startLines = new LinkedHashSet<>();
        for (String content : start.values()) {
            for (String line : content.split("\n")) startLines.add(normalize(line));
        }
        Set<String> out = new LinkedHashSet<>();
        for (String content : solution.values()) {
            for (String line : content.split("\n")) {
                String n = normalize(line);
                if (!n.isEmpty() && !startLines.contains(n) && isAnswerLine(n)) out.add(n);
            }
        }
        return new ArrayList<>(out);
    }

    /** The extension's sectionId: the heading's visible text, NFC, lower case, other characters as dashes. */
    public static String sectionId(String headingMarkdown) {
        String visible = LINK.matcher(headingMarkdown).replaceAll("$1");
        String s = Normalizer.normalize(visible, Normalizer.Form.NFC).toLowerCase(Locale.ROOT)
                .replaceAll("[^\\p{L}\\p{N}]+", "-");
        return s.replaceAll("^-+|-+$", "");
    }

    /** `##` sections of task.md, in order. Text before the first `##` is not a section. */
    public static List<CoursePack.Section> sections(String taskMd) {
        List<CoursePack.Section> out = new ArrayList<>();
        if (taskMd == null) return out;
        String title = null;
        StringBuilder body = new StringBuilder();
        boolean inFence = false;
        for (String line : taskMd.split("\n")) {
            if (line.startsWith("```")) inFence = !inFence;
            if (!inFence && line.startsWith("## ")) {
                if (title != null) out.add(new CoursePack.Section(sectionId(title), title, body.toString().strip()));
                title = line.substring(3).strip();
                body.setLength(0);
            } else if (title != null) {
                body.append(line).append('\n');
            }
        }
        if (title != null) out.add(new CoursePack.Section(sectionId(title), title, body.toString().strip()));
        return out;
    }

    /** test(id, title, fn) calls of tests.js in order (same pattern as the extension's extractTests). */
    public static List<CoursePack.TestDef> extractTests(String source) {
        List<CoursePack.TestDef> out = new ArrayList<>();
        if (source == null) return out;
        Matcher m = TEST.matcher(source);
        while (m.find()) out.add(new CoursePack.TestDef(m.group(2), m.group(4)));
        return out;
    }
}
