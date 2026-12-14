package dev.edulive;

import static org.assertj.core.api.Assertions.assertThat;

import dev.edulive.tutor.TutorModel;
import dev.edulive.tutor.TutorReply;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.WebSocket;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.UUID;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.CompletionStage;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import java.util.function.Predicate;
import java.util.stream.Stream;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/** A whole class against a real PostgreSQL: pack upload, room, join, events, dashboard state, tutor, close. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
        "edu.room-create-policy=passcode",
        "edu.room-create-passcode=team-secret",
        "edu.tutor.cooldown-sec=0",
        "edu.tutor.per-task-limit=2",
})
@Testcontainers
@Import(ServerIntegrationTest.FakeModelConfig.class)
class ServerIntegrationTest {
    @Container
    @ServiceConnection
    static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:17-alpine");

    @DynamicPropertySource
    static void dataDir(DynamicPropertyRegistry r) throws IOException {
        Path d = Files.createTempDirectory("edu-live-test");
        r.add("edu.data-dir", d::toString);
    }

    /** Answers from a script the test fills before each tutor call. */
    static class FakeModel implements TutorModel {
        final Deque<TutorReply> script = new ArrayDeque<>();
        int calls;

        @Override
        public boolean available() {
            return true;
        }

        @Override
        public synchronized Reply complete(String model, String system, String user) {
            calls++;
            TutorReply r = script.isEmpty() ? new TutorReply("(no script)", "", "") : script.pollFirst();
            return new Reply(r, "end_turn", model, 100, 20, 0);
        }
    }

    @TestConfiguration
    static class FakeModelConfig {
        @Bean
        @Primary
        FakeModel fakeModel() {
            return new FakeModel();
        }
    }

    @LocalServerPort
    int port;
    @Autowired
    ObjectMapper mapper;
    @Autowired
    FakeModel model;

    final HttpClient http = HttpClient.newHttpClient();

    @Test
    void wholeClass() throws Exception {
        assertThat(get("/api/v1/health", null).body()).contains("\"ok\":true");

        // pack: wrong passcode, then stored once
        byte[] zip = zipCourse(Path.of("../courses/web-basics"));
        assertThat(upload(zip, "wrong").statusCode()).isEqualTo(401);
        HttpResponse<String> up = upload(zip, "team-secret");
        assertThat(up.statusCode()).isEqualTo(201);
        assertThat(json(up).get("created").asBoolean()).isTrue();
        assertThat(upload(zip, "team-secret").statusCode()).isEqualTo(200);

        // room and student
        HttpResponse<String> created = post("/api/v1/rooms", null, """
                {"title":"Lớp 1","courseId":"web-basics","courseVersion":"0.3.1","ownerName":"강사","passcode":"team-secret"}""");
        assertThat(created.statusCode()).isEqualTo(201);
        JsonNode room = json(created);
        String code = room.get("code").stringValue();
        String owner = room.get("ownerToken").stringValue();
        assertThat(code).hasSize(6).doesNotContain("0", "O", "1", "I", "L");
        JsonNode joined = json(post("/api/v1/rooms/" + code + "/join", null, """
                {"displayName":"An","seat":"3","clientVersion":"0.1.0","courseId":"web-basics","courseVersion":"0.3.1"}"""));
        String student = joined.get("token").stringValue();
        String studentId = joined.get("studentId").stringValue();
        assertThat(joined.get("courseMatches").asBoolean()).isTrue();

        // student socket: auth, ai modes, events with acks, a resend stored once
        Ws s = Ws.open(port, "/ws/student");
        s.send("{\"type\":\"auth\",\"token\":\"" + student + "\"}");
        assertThat(s.next(m -> m.contains("auth.ok"))).contains(studentId);
        assertThat(s.next(m -> m.contains("cmd.ai.modes"))).contains("\"hint\":true");
        String task = "01-first-page/02-cafe-name";
        event(s, UUID.randomUUID(), "task.opened", "{\"taskId\":\"" + task + "\"}");
        UUID checkId = UUID.randomUUID();
        String check = "{\"taskId\":\"" + task + "\",\"attempt\":1,\"passed\":false,\"results\":["
                + "{\"id\":\"has_one_h1\",\"status\":\"pass\"},{\"id\":\"has_p\",\"status\":\"fail\"}],\"runtimeErrors\":[]}";
        event(s, checkId, "check.completed", check);
        event(s, checkId, "check.completed", check);

        // instructor socket sees one failed attempt
        Ws t = Ws.open(port, "/ws/instructor");
        t.send("{\"type\":\"auth\",\"token\":\"" + owner + "\"}");
        assertThat(t.next(m -> m.contains("auth.ok"))).contains("owner");
        JsonNode st = state(t, n -> n.path("students").get(0).path("tasks").has(task));
        JsonNode taskState = st.path("students").get(0).path("tasks").get(task);
        assertThat(taskState.get("status").stringValue()).isEqualTo("failed");
        assertThat(taskState.get("attempts").asInt()).isEqualTo(1);
        assertThat(taskState.get("failing").get(0).stringValue()).isEqualTo("has_p");
        assertThat(st.path("course").path("lessons").size()).isEqualTo(3);
        assertThat(st.get("serverTime").isString()).isTrue();
        JsonNode cafeItem = st.path("course").path("lessons").get(0).path("items").get(1);
        assertThat(cafeItem.path("tests").get(2).get("title").stringValue()).isEqualTo("Có một đoạn văn (p) giới thiệu quán");
        assertThat(st.path("course").path("lessons").get(0).path("items").get(0).path("sections").get(0).get("id").stringValue())
                .isEqualTo("thẻ-là-gì");

        // tutor: order, level 1, level 2
        String hint2 = tutorBody(task, "hint", 2);
        assertThat(post("/api/v1/tutor", student, hint2).statusCode()).isEqualTo(409);
        model.script.add(new TutorReply("Câu giới thiệu đã hiện trên trang chưa? Nó nằm trong phần tử nào?", "", "소개 문장 위치"));
        HttpResponse<String> l1 = post("/api/v1/tutor", student, tutorBody(task, "hint", 1));
        assertThat(l1.statusCode()).isEqualTo(200);
        assertThat(json(l1).get("text").stringValue()).contains("Câu giới thiệu");
        assertThat(json(l1).get("followupQuestion").isNull()).isTrue();
        model.script.add(new TutorReply("Dùng phần tử đoạn văn:\n```html\n<___>câu giới thiệu</___>\n```", "Bạn đặt nó ở đâu?", "p 빈칸"));
        assertThat(post("/api/v1/tutor", student, hint2).statusCode()).isEqualTo(200);

        // validation: a level-1 answer with a tag twice → 422; then the per-task limit (2 in this test) → 429
        String menu = "01-first-page/04-menu";
        model.script.add(new TutorReply("Dùng thẻ <ul> nhé", "", "x"));
        model.script.add(new TutorReply("Viết <li> vào", "", "x"));
        assertThat(post("/api/v1/tutor", student, tutorBody(menu, "hint", 1)).statusCode()).isEqualTo(422);
        model.script.add(new TutorReply("Thực đơn của bạn trông thế nào trong phần xem trước?", "", "목록 보기"));
        assertThat(post("/api/v1/tutor", student, tutorBody(menu, "hint", 1)).statusCode()).isEqualTo(200);
        HttpResponse<String> limited = post("/api/v1/tutor", student, tutorBody(menu, "hint", 1));
        assertThat(limited.statusCode()).isEqualTo(429);
        assertThat(json(limited).get("retryAfterSec").asLong()).isPositive();
        JsonNode withLog = state(t, n -> n.path("aiLog").size() >= 4);
        assertThat(withLog.path("aiLog").get(1).get("ok").asBoolean()).isFalse();
        assertThat(withLog.path("aiLog").get(1).get("validatorFailures").toString()).contains("l1_code");

        // instructor control: AI switch, announcement, hands
        t.send("{\"type\":\"ai.modes\",\"enabled\":{\"hint\":false}}");
        assertThat(s.next(m -> m.contains("cmd.ai.modes") && m.contains("\"hint\":false"))).isNotNull();
        HttpResponse<String> off = post("/api/v1/tutor", student, tutorBody(task, "hint", 1));
        assertThat(off.statusCode()).isEqualTo(503);
        assertThat(off.body()).contains("ai_off");
        t.send("{\"type\":\"send\",\"target\":{\"all\":true},\"cmd\":{\"type\":\"cmd.announce\",\"payload\":{\"text\":\"Nghỉ 5 phút\"}}}");
        assertThat(s.next(m -> m.contains("cmd.announce"))).contains("Nghỉ 5 phút");
        event(s, UUID.randomUUID(), "hand.raised", "{\"taskId\":\"" + task + "\",\"text\":\"Em không hiểu\"}");
        event(s, UUID.randomUUID(), "snapshot.code", "{\"taskId\":\"" + task + "\",\"reason\":\"hand\",\"files\":[{\"path\":\"index.html\",\"content\":\"<h1>Quán</h1>\"}]}");
        assertThat(state(t, n -> !n.path("students").get(0).path("hand").isNull())
                .path("students").get(0).path("hand").get("text").stringValue()).isEqualTo("Em không hiểu");
        HttpResponse<String> snap = get("/api/v1/rooms/" + code + "/students/" + studentId + "/code", owner);
        assertThat(snap.statusCode()).isEqualTo(200);
        assertThat(snap.body()).contains("<h1>Quán</h1>");
        assertThat(get("/api/v1/rooms/" + code + "/students/" + studentId + "/code", student).statusCode()).isEqualTo(403);
        t.send("{\"type\":\"send\",\"target\":{\"students\":[\"" + studentId + "\"]},\"cmd\":{\"type\":\"cmd.hand.reply\",\"payload\":{\"text\":\"Thầy đến ngay\"}}}");
        assertThat(s.next(m -> m.contains("cmd.hand.reply"))).contains("Thầy đến ngay");
        assertThat(state(t, n -> !n.path("students").get(0).path("lastReply").isNull())
                .path("students").get(0).get("lastReply").stringValue()).isEqualTo("Thầy đến ngay");
        t.send("{\"type\":\"hand.resolve\",\"studentId\":\"" + studentId + "\"}");
        assertThat(s.next(m -> m.contains("cmd.hand.resolved"))).isNotNull();
        event(s, UUID.randomUUID(), "hand.raised", "{\"taskId\":\"" + task + "\"}");
        assertThat(state(t, n -> !n.path("students").get(0).path("hand").isNull())
                .path("students").get(0).get("lastReply").isNull()).isTrue();  // a new hand has no old reply

        // signals CSV, then closing the room
        HttpResponse<String> csv = get("/api/v1/rooms/" + code + "/signals.csv", owner);
        assertThat(csv.body()).contains("course,version,item,target,signal,value", "status_failed", "test_fail",
                "ai_answered", "ai_validation_failed");
        assertThat(post("/api/v1/rooms/" + code + "/close", student, "{}").statusCode()).isEqualTo(403);
        assertThat(post("/api/v1/rooms/" + code + "/close", owner, "{}").statusCode()).isEqualTo(204);
        assertThat(s.next(m -> m.contains("room.closed"))).isNotNull();
        assertThat(post("/api/v1/rooms/" + code + "/join", null, "{\"displayName\":\"Bình\"}").statusCode()).isEqualTo(410);
    }

    // ---- helpers ----

    String tutorBody(String task, String mode, int level) {
        return """
                {"requestId":"%s","taskId":"%s","mode":"%s","level":%d,
                 "files":[{"path":"index.html","content":"<h1>Quán</h1>"}],
                 "check":{"failing":["has_p"],"errors":[]},"console":[]}""".formatted(UUID.randomUUID(), task, mode, level);
    }

    void event(Ws s, UUID id, String type, String payload) throws InterruptedException {
        s.send("{\"v\":1,\"id\":\"" + id + "\",\"type\":\"" + type + "\",\"ts\":\"2026-12-14T08:00:00Z\",\"payload\":" + payload + "}");
        assertThat(s.next(m -> m.contains("\"ack\"") && m.contains(id.toString()))).isNotNull();
    }

    JsonNode state(Ws t, Predicate<JsonNode> ok) throws InterruptedException {
        long until = System.currentTimeMillis() + 10_000;
        while (System.currentTimeMillis() < until) {
            String m = t.inbox.poll(500, TimeUnit.MILLISECONDS);
            if (m == null || !m.contains("\"state\"")) continue;
            JsonNode st = mapper.readTree(m).get("state");
            if (st.path("students").size() > 0 && ok.test(st)) return st;
        }
        throw new AssertionError("no matching state");
    }

    JsonNode json(HttpResponse<String> r) {
        return mapper.readTree(r.body());
    }

    HttpResponse<String> get(String path, String token) throws IOException, InterruptedException {
        HttpRequest.Builder b = HttpRequest.newBuilder(URI.create("http://localhost:" + port + path)).GET();
        if (token != null) b.header("Authorization", "Bearer " + token);
        return http.send(b.build(), HttpResponse.BodyHandlers.ofString());
    }

    HttpResponse<String> post(String path, String token, String body) throws IOException, InterruptedException {
        HttpRequest.Builder b = HttpRequest.newBuilder(URI.create("http://localhost:" + port + path))
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(body));
        if (token != null) b.header("Authorization", "Bearer " + token);
        return http.send(b.build(), HttpResponse.BodyHandlers.ofString());
    }

    HttpResponse<String> upload(byte[] zip, String passcode) throws IOException, InterruptedException {
        String boundary = "edu" + UUID.randomUUID();
        ByteArrayOutputStream body = new ByteArrayOutputStream();
        body.writeBytes(("--" + boundary + "\r\nContent-Disposition: form-data; name=\"passcode\"\r\n\r\n" + passcode + "\r\n")
                .getBytes(StandardCharsets.UTF_8));
        body.writeBytes(("--" + boundary + "\r\nContent-Disposition: form-data; name=\"pack\"; filename=\"pack.zip\"\r\n"
                + "Content-Type: application/zip\r\n\r\n").getBytes(StandardCharsets.UTF_8));
        body.writeBytes(zip);
        body.writeBytes(("\r\n--" + boundary + "--\r\n").getBytes(StandardCharsets.UTF_8));
        HttpRequest req = HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/api/v1/packs"))
                .header("Content-Type", "multipart/form-data; boundary=" + boundary)
                .POST(HttpRequest.BodyPublishers.ofByteArray(body.toByteArray())).build();
        return http.send(req, HttpResponse.BodyHandlers.ofString());
    }

    static byte[] zipCourse(Path dir) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        try (ZipOutputStream z = new ZipOutputStream(out); Stream<Path> files = Files.walk(dir)) {
            for (Path p : files.filter(Files::isRegularFile).sorted().toList()) {
                z.putNextEntry(new ZipEntry("web-basics/" + dir.relativize(p).toString().replace('\\', '/')));
                z.write(Files.readAllBytes(p));
                z.closeEntry();
            }
        }
        return out.toByteArray();
    }

    /** A java.net.http WebSocket that queues whole text messages. */
    static final class Ws implements WebSocket.Listener {
        final BlockingQueue<String> inbox = new LinkedBlockingQueue<>();
        private final StringBuilder buf = new StringBuilder();
        WebSocket socket;

        static Ws open(int port, String path) {
            Ws w = new Ws();
            w.socket = HttpClient.newHttpClient().newWebSocketBuilder()
                    .buildAsync(URI.create("ws://localhost:" + port + path), w).join();
            return w;
        }

        void send(String text) {
            socket.sendText(text, true).join();
        }

        String next(Predicate<String> match) throws InterruptedException {
            long until = System.currentTimeMillis() + 10_000;
            while (System.currentTimeMillis() < until) {
                String m = inbox.poll(500, TimeUnit.MILLISECONDS);
                if (m != null && match.test(m)) return m;
            }
            throw new AssertionError("no matching message");
        }

        @Override
        public CompletionStage<?> onText(WebSocket ws, CharSequence data, boolean last) {
            buf.append(data);
            if (last) {
                inbox.add(buf.toString());
                buf.setLength(0);
            }
            ws.request(1);
            return null;
        }
    }
}
