package dev.edulive.tutor;

import static org.assertj.core.api.Assertions.assertThat;

import dev.edulive.pack.CoursePack;
import dev.edulive.pack.PackLoader;
import java.nio.file.Path;
import java.util.List;
import org.junit.jupiter.api.Test;

class PromptBuilderTest {
    static final CoursePack PACK = PackLoader.load(Path.of("../courses/web-basics"));
    static final CoursePack.Item CAFE = PACK.item("01-first-page/02-cafe-name").orElseThrow();
    static final List<TutorRequest.FileEntry> FILES = List.of(new TutorRequest.FileEntry("index.html", "<h1>Quán</h1>\nCà phê ngon"));

    static TutorRequest hint(int level) {
        return new TutorRequest("r1", CAFE.id(), "hint", level, null, null, null, FILES,
                new TutorRequest.Check(List.of("has_p", "p_outside_h1"), List.of()), List.of("log 1"));
    }

    @Test
    void levelOneHasDirectionButNoTestsOrLevelTwoGuide() {
        PromptBuilder.Prompt p = PromptBuilder.build(PACK, CAFE, hint(1));
        assertThat(p.system()).contains("베트남어", "<glossary>");
        assertThat(p.user()).contains("<task", "<check>", "<code path=\"index.html\">", "<guide>", "방향(1단계)",
                "힌트 1단계");
        assertThat(p.user()).doesNotContain("<tests>", "핵심(2단계)", "흔한 실수");
        assertThat(p.user()).doesNotContain("Quán Cà Phê Phố Cổ</h1>");  // never the solution
    }

    @Test
    void levelTwoAddsTestsGuideAndMistakes() {
        String u = PromptBuilder.build(PACK, CAFE, hint(2)).user();
        assertThat(u).contains("<tests>", "핵심(2단계)", "흔한 실수", "힌트 2단계");
    }

    @Test
    void ruleSelectionFollowsTestOrder() {
        CoursePack.HintRule r = PromptBuilder.selectRule(CAFE, hint(1)).orElseThrow();
        assertThat(r.failing()).containsExactly("has_p");
    }

    @Test
    void reexplainSendsTheSectionAndNoStudentCode() {
        CoursePack.Item theory = PACK.item("01-first-page/01-what-is-html").orElseThrow();
        String section = theory.sections().get(1).id();
        TutorRequest req = new TutorRequest("r2", theory.id(), "reexplain", null, section, null, null, FILES, null, null);
        String u = PromptBuilder.build(PACK, theory, req).user();
        assertThat(u).contains("학생이 어려워한 절", "다시 설명");
        assertThat(u).doesNotContain("<code", "<check>");
    }

    @Test
    void conceptGetsOnlyASummaryAndTheQuestion() {
        TutorRequest req = new TutorRequest("r3", CAFE.id(), "concept", null, null, "phần tử là gì?", null, FILES, null, null);
        String u = PromptBuilder.build(PACK, CAFE, req).user();
        assertThat(u).contains("<question>phần tử là gì?</question>", "개념 질문");
        assertThat(u).doesNotContain("<code", "Yêu cầu");
    }
}
