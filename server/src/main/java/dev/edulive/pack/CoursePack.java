package dev.edulive.pack;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

/** A full course pack (with solutions) as the tutor needs it. Field meanings: course-author skill, references/format.md. */
public record CoursePack(
        String id,
        String version,
        String title,
        String language,
        String audience,
        String projectTitle,
        String projectAbout,
        List<Lesson> lessons,
        List<Item> items,
        List<GlossaryEntry> glossary) {

    public record Lesson(String id, String title, List<String> itemIds) {
    }

    public record GlossaryEntry(String term, String text, String note) {
    }

    public record TestDef(String id, String title) {
    }

    /** One hints.yaml rule (format.md 10). */
    public record HintRule(List<String> failing, String error, List<String> mistakes, String l1, String l2) {
    }

    /** A `##` section of task.md; id is the slug the extension uses for "hard to understand". */
    public record Section(String id, String title, String body) {
    }

    public record Item(
            String id,
            String lessonId,
            int index,
            String kind,
            String title,
            List<String> introduces,
            List<String> uses,
            String taskMd,
            List<Section> sections,
            String objectives,
            List<String> spoilers,
            String entry,
            List<String> files,
            List<TestDef> tests,
            String testsSource,
            List<HintRule> hints,
            Map<String, String> startFiles,
            Map<String, String> solutionFiles,
            List<String> solutionOnlyLines) {

        public boolean exercise() {
            return "closed".equals(kind) || "open".equals(kind);
        }

        public Optional<Section> section(String sectionId) {
            return sections.stream().filter(s -> s.id().equals(sectionId)).findFirst();
        }

        public String testTitle(String testId) {
            return tests.stream().filter(t -> t.id().equals(testId)).map(TestDef::title).findFirst().orElse(testId);
        }
    }

    public Optional<Item> item(String itemId) {
        return items.stream().filter(i -> i.id().equals(itemId)).findFirst();
    }

    /** L(t): the concepts introduced by every item before t in course order (format.md 1.3). */
    public Set<String> learnedBefore(Item t) {
        Set<String> out = new LinkedHashSet<>();
        for (Item i : items) {
            if (i.index() >= t.index()) break;
            out.addAll(i.introduces());
        }
        return out;
    }

    /** Section titles of theory pages before t; quoting one of them in an L1 hint is not a spoiler (hints.md 3). */
    public List<String> theoryTitlesBefore(Item t) {
        List<String> out = new ArrayList<>();
        for (Item i : items) {
            if (i.index() >= t.index()) break;
            if ("theory".equals(i.kind())) i.sections().forEach(s -> out.add(s.title()));
        }
        return out;
    }

    public Optional<GlossaryEntry> term(String term) {
        return glossary.stream().filter(g -> g.term().equals(term)).findFirst();
    }
}
