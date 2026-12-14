package dev.edulive.pack;

import static org.assertj.core.api.Assertions.assertThat;

import java.nio.file.Path;
import org.junit.jupiter.api.Test;

class PackLoaderTest {
    static final CoursePack PACK = PackLoader.load(Path.of("../courses/web-basics"));

    @Test
    void readsCourseOrderTestsAndHints() {
        assertThat(PACK.id()).isEqualTo("web-basics");
        assertThat(PACK.language()).isEqualTo("vi");
        assertThat(PACK.items()).hasSize(12);
        CoursePack.Item cafe = PACK.item("01-first-page/02-cafe-name").orElseThrow();
        assertThat(cafe.exercise()).isTrue();
        assertThat(cafe.tests()).extracting(CoursePack.TestDef::id)
                .containsExactly("has_one_h1", "h1_not_empty", "has_p", "p_outside_h1");
        assertThat(cafe.hints()).hasSize(3);
        assertThat(cafe.hints().get(1).failing()).containsExactly("has_p");
        assertThat(cafe.hints().get(1).mistakes()).isNotEmpty();
    }

    @Test
    void solutionOnlyLinesFollowFormat13() {
        CoursePack.Item cafe = PACK.item("01-first-page/02-cafe-name").orElseThrow();
        assertThat(cafe.solutionOnlyLines()).contains("<h1>Quán Cà Phê Phố Cổ</h1>", "<p>Cà phê trứng ngon nhất phố cổ.</p>");
        assertThat(cafe.solutionOnlyLines()).doesNotContain("<!DOCTYPE html>", "</body>");
        CoursePack.Item colors = PACK.item("03-first-css/04-page-colors").orElseThrow();
        assertThat(colors.solutionOnlyLines()).contains("background-color: oldlace;");
    }

    @Test
    void sectionsAndLearnedConcepts() {
        CoursePack.Item theory = PACK.item("01-first-page/01-what-is-html").orElseThrow();
        // the same ids as the extension's sectionId (packages/extension/test/unit.test.ts)
        assertThat(theory.sections()).extracting(CoursePack.Section::id)
                .containsExactly("thẻ-là-gì", "thẻ-mở-thẻ-đóng-và-phần-tử", "thử-quên-thẻ-đóng", "tóm-tắt");
        CoursePack.Item cafe = PACK.item("01-first-page/02-cafe-name").orElseThrow();
        assertThat(PACK.learnedBefore(cafe)).containsAll(theory.introduces());
        assertThat(PACK.theoryTitlesBefore(cafe)).contains("Thẻ là gì");
    }

    @Test
    void leakRuleIgnoresMidWordMatches() {
        assertThat(TextRules.leaks("color: red;", "background-color: red;")).isFalse();
        assertThat(TextRules.leaks("color: red;", "h1 { color: red; }")).isTrue();
        assertThat(TextRules.isAnswerLine("color: red;")).isTrue();
        assertThat(TextRules.isAnswerLine("</h1>")).isFalse();
    }
}
