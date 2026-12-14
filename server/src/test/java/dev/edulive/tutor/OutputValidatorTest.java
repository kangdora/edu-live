package dev.edulive.tutor;

import static org.assertj.core.api.Assertions.assertThat;

import dev.edulive.pack.CoursePack;
import dev.edulive.pack.PackLoader;
import java.nio.file.Path;
import java.util.List;
import org.junit.jupiter.api.Test;

class OutputValidatorTest {
    static final CoursePack PACK = PackLoader.load(Path.of("../courses/web-basics"));
    static final CoursePack.Item CAFE = PACK.item("01-first-page/02-cafe-name").orElseThrow();
    static final CoursePack.Item COLORS = PACK.item("03-first-css/04-page-colors").orElseThrow();

    static List<String> codes(TutorReply r, String mode, Integer level, CoursePack.Item item) {
        return OutputValidator.check(r, mode, level, item, PACK.theoryTitlesBefore(item)).stream()
                .map(OutputValidator.Failure::code).toList();
    }

    @Test
    void cleanLevelOnePasses() {
        TutorReply r = new TutorReply("Hãy nhìn phần xem trước: câu giới thiệu có nằm riêng một dòng không?",
                "Câu giới thiệu của bạn đang ở đâu?", "소개 문장의 위치를 보게 함");
        assertThat(codes(r, "hint", 1, CAFE)).isEmpty();
    }

    @Test
    void levelOneRejectsTagsCodeAndSpoilers() {
        assertThat(codes(new TutorReply("Dùng thẻ <p> nhé.", "", "x"), "hint", 1, CAFE)).contains("l1_code");
        assertThat(codes(new TutorReply("Viết h1 { color: red; } nhé.", "", "x"), "hint", 1, CAFE)).contains("l1_code");
        assertThat(codes(new TutorReply("Hãy đổi background-color của trang.", "", "x"), "hint", 1, COLORS))
                .contains("l1_spoiler");
        assertThat(codes(new TutorReply("Hãy đổi màu nền của Body nhé.", "", "x"), "hint", 1, COLORS))
                .contains("l1_spoiler");
    }

    @Test
    void levelTwoCodeMustBeShortWithBlanks() {
        String fourLines = "Dùng phần tử đoạn văn:\n```html\n<p>\n___\n</p>\n<p></p>\n```";
        assertThat(codes(new TutorReply(fourLines, "", "x"), "hint", 2, CAFE)).contains("l2_code_lines");
        String noBlank = "```html\n<p>Xin chào</p>\n```";
        assertThat(codes(new TutorReply(noBlank, "", "x"), "hint", 2, CAFE)).contains("l2_no_blank");
        String ok = "Câu giới thiệu cần phần tử đoạn văn:\n```html\n<___>câu giới thiệu</___>\n```";
        assertThat(codes(new TutorReply(ok, "", "x"), "hint", 2, CAFE)).isEmpty();
    }

    @Test
    void anyModeRejectsSolutionOnlyLines() {
        TutorReply leak = new TutorReply("Thử thế này: body { background-color: oldlace; }", "", "x");
        assertThat(codes(leak, "review", null, COLORS)).contains("answer_line");
        assertThat(codes(leak, "concept", null, COLORS)).contains("answer_line");
    }

    @Test
    void emptyTextIsAFormatFailure() {
        assertThat(codes(new TutorReply(" ", "", "x"), "hint", 1, CAFE)).containsExactly("format");
    }
}
