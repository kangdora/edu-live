package dev.edulive.pack;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Stream;
import org.yaml.snakeyaml.LoaderOptions;
import org.yaml.snakeyaml.Yaml;
import org.yaml.snakeyaml.constructor.SafeConstructor;

/** Reads a full course pack folder (format.md). Only what the server needs: no previews, no polls. */
public final class PackLoader {
    private static final Set<String> TEXT_EXT = Set.of("html", "htm", "css", "js", "txt", "md", "json", "svg");

    private PackLoader() {
    }

    public static CoursePack load(Path root) {
        Map<String, Object> course = yaml(root.resolve("course.yaml"));
        String id = str(course, "id");
        String version = str(course, "version");
        if (id == null || version == null) throw new IllegalArgumentException("course.yaml needs id and version");
        Map<String, Object> project = map(course.get("project"));
        List<CoursePack.GlossaryEntry> glossary = new ArrayList<>();
        Path gp = root.resolve("glossary.yaml");
        if (Files.exists(gp)) {
            for (Object o : list(new Yaml(new SafeConstructor(new LoaderOptions())).load(read(gp)))) {
                Map<String, Object> g = map(o);
                if (str(g, "term") != null) glossary.add(new CoursePack.GlossaryEntry(str(g, "term"), str(g, "text"), str(g, "note")));
            }
        }
        List<CoursePack.Lesson> lessons = new ArrayList<>();
        List<CoursePack.Item> items = new ArrayList<>();
        for (Object lo : list(course.get("lessons"))) {
            String lessonId = String.valueOf(lo);
            Path ld = root.resolve(lessonId);
            Map<String, Object> lesson = yaml(ld.resolve("lesson.yaml"));
            List<String> itemIds = new ArrayList<>();
            for (Object io : list(lesson.get("items"))) {
                String itemDir = String.valueOf(io);
                String itemId = lessonId + "/" + itemDir;
                itemIds.add(itemId);
                items.add(item(ld.resolve(itemDir), itemId, lessonId, items.size()));
            }
            lessons.add(new CoursePack.Lesson(lessonId, str(lesson, "title"), itemIds));
        }
        return new CoursePack(id, version, str(course, "title"), str(course, "language"), str(course, "audience"),
                str(project, "title"), str(project, "about"), lessons, items, glossary);
    }

    private static CoursePack.Item item(Path dir, String id, String lessonId, int index) {
        Map<String, Object> task = yaml(dir.resolve("task.yaml"));
        String kind = str(task, "kind");
        Path md = dir.resolve("task.md");
        String taskMd = Files.exists(md) ? read(md) : "";
        Map<String, Object> ai = map(task.get("ai"));
        Path testsPath = dir.resolve("tests.js");
        String tests = Files.exists(testsPath) ? read(testsPath) : "";
        List<CoursePack.HintRule> hints = new ArrayList<>();
        Path hp = dir.resolve("hints.yaml");
        if (Files.exists(hp)) {
            for (Object o : list(new Yaml(new SafeConstructor(new LoaderOptions())).load(read(hp)))) {
                Map<String, Object> r = map(o);
                Map<String, Object> when = map(r.get("when"));
                List<String> mistakes = new ArrayList<>();
                for (Object m : list(r.get("mistakes"))) {
                    if (m instanceof String s) mistakes.add(s);
                    else if (str(map(m), "text") != null) mistakes.add(str(map(m), "text"));
                }
                hints.add(new CoursePack.HintRule(strings(when.get("failing")), str(when, "error"), mistakes,
                        str(r, "l1"), str(r, "l2")));
            }
        }
        Map<String, String> start = files(dir.resolve("start"));
        Map<String, String> solution = files(dir.resolve("solution"));
        return new CoursePack.Item(id, lessonId, index, kind, str(task, "title"), strings(task.get("introduces")),
                strings(task.get("uses")), taskMd, TextRules.sections(taskMd), str(ai, "objectives"),
                strings(ai.get("spoilers")), str(task, "entry"), strings(task.get("files")),
                TextRules.extractTests(tests), tests, hints, start, solution,
                TextRules.solutionOnlyLines(start, solution));
    }

    /** Text files under a folder, by path relative to it (forward slashes). Binary files are skipped. */
    private static Map<String, String> files(Path dir) {
        Map<String, String> out = new LinkedHashMap<>();
        if (!Files.isDirectory(dir)) return out;
        try (Stream<Path> s = Files.walk(dir)) {
            s.filter(Files::isRegularFile).sorted().forEach(p -> {
                String name = p.getFileName().toString();
                int dot = name.lastIndexOf('.');
                if (dot < 0 || !TEXT_EXT.contains(name.substring(dot + 1).toLowerCase())) return;
                out.put(dir.relativize(p).toString().replace('\\', '/'), read(p));
            });
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        return out;
    }

    private static Map<String, Object> yaml(Path p) {
        if (!Files.exists(p)) throw new IllegalArgumentException("missing " + p.getFileName());
        return map(new Yaml(new SafeConstructor(new LoaderOptions())).load(read(p)));
    }

    private static String read(Path p) {
        try {
            return Files.readString(p, StandardCharsets.UTF_8).replace("\r\n", "\n");
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> map(Object o) {
        return o instanceof Map<?, ?> m ? (Map<String, Object>) m : Map.of();
    }

    private static List<?> list(Object o) {
        return o instanceof List<?> l ? l : List.of();
    }

    private static List<String> strings(Object o) {
        List<String> out = new ArrayList<>();
        for (Object e : list(o)) if (e != null) out.add(String.valueOf(e));
        return out;
    }

    private static String str(Map<String, Object> m, String key) {
        Object v = m.get(key);
        return v == null ? null : String.valueOf(v);
    }
}
