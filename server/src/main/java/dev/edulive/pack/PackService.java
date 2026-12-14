package dev.edulive.pack;

import dev.edulive.common.ApiException;
import dev.edulive.config.EduProperties;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;
import java.util.stream.Stream;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.yaml.snakeyaml.LoaderOptions;
import org.yaml.snakeyaml.Yaml;
import org.yaml.snakeyaml.constructor.SafeConstructor;

/** Full course packs uploaded by instructors, unpacked under EDU_DATA_DIR/packs/<id>/<version> (DESIGN-v0.2 8.3). */
@Service
public class PackService {
    private static final Pattern ID = Pattern.compile("[a-z0-9][a-z0-9-]{0,63}");
    private static final Pattern VERSION = Pattern.compile("[0-9A-Za-z][0-9A-Za-z.+-]{0,31}");
    private static final long MAX_UNPACKED = 100L * 1024 * 1024;
    private static final int MAX_ENTRIES = 5000;

    private final JdbcTemplate jdbc;
    private final Path root;
    private final Map<String, CoursePack> cache = new ConcurrentHashMap<>();

    public PackService(JdbcTemplate jdbc, EduProperties props) {
        this.jdbc = jdbc;
        this.root = Path.of(props.dataDir()).toAbsolutePath().normalize().resolve("packs");
    }

    public record Stored(String courseId, String version, boolean created) {
    }

    public boolean exists(String courseId, String version) {
        if (courseId == null || version == null) return false;
        Integer n = jdbc.queryForObject("select count(*) from course_packs where course_id = ? and version = ?",
                Integer.class, courseId, version);
        return n != null && n > 0 && Files.exists(dir(courseId, version).resolve("course.yaml"));
    }

    /** Unpacks a zip safely, reads its course.yaml and keeps it unless the same id and version is already stored. */
    public Stored store(InputStream zip) {
        Path incoming = root.resolve(".incoming-" + UUID.randomUUID());
        try {
            Files.createDirectories(incoming);
            unzip(zip, incoming);
            Path courseRoot = findCourseRoot(incoming);
            Map<?, ?> course = new Yaml(new SafeConstructor(new LoaderOptions()))
                    .load(Files.readString(courseRoot.resolve("course.yaml")));
            String id = course == null ? null : String.valueOf(course.get("id"));
            String version = course == null ? null : String.valueOf(course.get("version"));
            if (id == null || !ID.matcher(id).matches() || version == null || !VERSION.matcher(version).matches()) {
                throw badPack("course.yaml id or version is missing or malformed");
            }
            if (exists(id, version)) return new Stored(id, version, false);
            CoursePack pack;
            try {
                pack = PackLoader.load(courseRoot);
            } catch (RuntimeException e) {
                throw badPack(e.getMessage());
            }
            if (pack.items().stream().anyMatch(i -> i.exercise() && i.solutionFiles().isEmpty())) {
                throw badPack("this is a student pack: exercises have no solution/");
            }
            Path target = dir(id, version);
            Files.createDirectories(target.getParent());
            deleteTree(target);
            Files.move(courseRoot, target, StandardCopyOption.ATOMIC_MOVE);
            jdbc.update("insert into course_packs (course_id, version) values (?, ?) on conflict do nothing", id, version);
            cache.put(id + "@" + version, pack);
            return new Stored(id, version, true);
        } catch (IOException e) {
            throw badPack("cannot read zip: " + e.getMessage());
        } finally {
            deleteTree(incoming);
        }
    }

    public CoursePack load(String courseId, String version) {
        return cache.computeIfAbsent(courseId + "@" + version, k -> {
            Path d = dir(courseId, version);
            if (!Files.exists(d.resolve("course.yaml"))) throw new ApiException(HttpStatus.NOT_FOUND, "pack_not_found");
            return PackLoader.load(d);
        });
    }

    private Path dir(String courseId, String version) {
        return root.resolve(courseId).resolve(version);
    }

    private void unzip(InputStream in, Path dest) throws IOException {
        long total = 0;
        int count = 0;
        try (ZipInputStream z = new ZipInputStream(in)) {
            ZipEntry e;
            byte[] buf = new byte[64 * 1024];
            while ((e = z.getNextEntry()) != null) {
                if (++count > MAX_ENTRIES) throw badPack("too many files");
                String name = e.getName().replace('\\', '/');
                if (name.startsWith("__MACOSX/") || e.isDirectory()) continue;
                Path out = dest.resolve(name).normalize();
                if (!out.startsWith(dest)) throw badPack("bad path in zip: " + name);
                Files.createDirectories(out.getParent());
                try (OutputStream os = Files.newOutputStream(out)) {
                    int n;
                    while ((n = z.read(buf)) > 0) {
                        total += n;
                        if (total > MAX_UNPACKED) throw badPack("pack is too large");
                        os.write(buf, 0, n);
                    }
                }
            }
        }
    }

    /** course.yaml at the zip root, or inside its single top folder. */
    private static Path findCourseRoot(Path dir) throws IOException {
        if (Files.exists(dir.resolve("course.yaml"))) return dir;
        try (Stream<Path> s = Files.list(dir)) {
            List<Path> subs = s.filter(Files::isDirectory).toList();
            if (subs.size() == 1 && Files.exists(subs.get(0).resolve("course.yaml"))) return subs.get(0);
        }
        throw badPack("no course.yaml at the top of the zip");
    }

    private static ApiException badPack(String detail) {
        return new ApiException(HttpStatus.BAD_REQUEST, "bad_pack").with("detail", detail);
    }

    private static void deleteTree(Path p) {
        if (!Files.exists(p)) return;
        try (Stream<Path> s = Files.walk(p)) {
            s.sorted(Comparator.reverseOrder()).forEach(x -> {
                try {
                    Files.deleteIfExists(x);
                } catch (IOException e) {
                    throw new UncheckedIOException(e);
                }
            });
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}
