package dev.edulive.common;

import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.http.HttpStatus;

/** An error the API answers with `{ "reason": "...", ... }` and the given status (protocol/README.md 1). */
public class ApiException extends RuntimeException {
    private final HttpStatus status;
    private final Map<String, Object> body = new LinkedHashMap<>();

    public ApiException(HttpStatus status, String reason) {
        super(reason);
        this.status = status;
        body.put("reason", reason);
    }

    public ApiException with(String key, Object value) {
        body.put(key, value);
        return this;
    }

    public HttpStatus status() {
        return status;
    }

    public Map<String, Object> body() {
        return body;
    }

    public static ApiException badRequest(String detail) {
        return new ApiException(HttpStatus.BAD_REQUEST, "bad_request").with("detail", detail);
    }

    public static ApiException unauthorized() {
        return new ApiException(HttpStatus.UNAUTHORIZED, "unauthorized");
    }

    public static ApiException forbidden() {
        return new ApiException(HttpStatus.FORBIDDEN, "forbidden");
    }
}
