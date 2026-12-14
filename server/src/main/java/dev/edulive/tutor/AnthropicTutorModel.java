package dev.edulive.tutor;

import com.anthropic.client.AnthropicClient;
import com.anthropic.client.okhttp.AnthropicOkHttpClient;
import com.anthropic.core.JsonSchemaLocalValidation;
import com.anthropic.models.beta.AnthropicBeta;
import com.anthropic.models.beta.messages.BetaCacheControlEphemeral;
import com.anthropic.models.beta.messages.BetaOutputConfig;
import com.anthropic.models.beta.messages.BetaStopReason;
import com.anthropic.models.beta.messages.BetaTextBlockParam;
import com.anthropic.models.beta.messages.MessageCreateParams;
import com.anthropic.models.beta.messages.StructuredMessage;
import com.anthropic.models.beta.messages.StructuredMessageCreateParams;
import dev.edulive.config.EduProperties;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.List;
import org.springframework.stereotype.Component;

/**
 * Claude through the official Java SDK: structured output (TutorReply), the cached system prompt, effort from
 * TUTOR_EFFORT, and server-side refusal fallbacks ("default"), which reroute a refused request by category.
 */
@Component
public class AnthropicTutorModel implements TutorModel {
    private final EduProperties props;
    private final boolean available;
    private volatile AnthropicClient client;

    public AnthropicTutorModel(EduProperties props) {
        this.props = props;
        this.available = hasCredentials(props.tutor().apiKey());
    }

    /** ANTHROPIC_API_KEY (from .env or the environment), ANTHROPIC_AUTH_TOKEN, or an `ant auth login` profile. */
    static boolean hasCredentials(String apiKey) {
        if (notBlank(apiKey) || notBlank(System.getenv("ANTHROPIC_API_KEY")) || notBlank(System.getenv("ANTHROPIC_AUTH_TOKEN"))) {
            return true;
        }
        return Files.isDirectory(Path.of(System.getProperty("user.home"), ".config", "anthropic"));
    }

    private static boolean notBlank(String s) {
        return s != null && !s.isBlank();
    }

    @Override
    public boolean available() {
        return available;
    }

    private AnthropicClient client() {
        AnthropicClient c = client;
        if (c == null) {
            synchronized (this) {
                c = client;
                if (c == null) {
                    AnthropicOkHttpClient.Builder b = AnthropicOkHttpClient.builder();
                    if (notBlank(props.tutor().apiKey())) b.apiKey(props.tutor().apiKey());
                    else b.fromEnv();
                    c = b.timeout(Duration.ofSeconds(props.tutor().timeoutSec())).maxRetries(0).build();
                    client = c;
                }
            }
        }
        return c;
    }

    @Override
    public Reply complete(String model, String system, String user) throws ModelException {
        StructuredMessageCreateParams<TutorReply> params = MessageCreateParams.builder()
                .model(model)
                .maxTokens(8000L)
                .systemOfBetaTextBlockParams(List.of(BetaTextBlockParam.builder()
                        .text(system)
                        .cacheControl(BetaCacheControlEphemeral.builder().build())
                        .build()))
                .addUserMessage(user)
                .outputConfig(TutorReply.class, BetaOutputConfig.Effort.of(props.tutor().effort()), JsonSchemaLocalValidation.YES)
                .fallbacksDefault()
                .addBeta(AnthropicBeta.SERVER_SIDE_FALLBACK_2026_07_01)
                .build();
        StructuredMessage<TutorReply> msg;
        try {
            msg = client().beta().messages().create(params);
        } catch (RuntimeException e) {
            throw new ModelException(e.getClass().getSimpleName() + ": " + e.getMessage(), e);
        }
        String stop = msg.stopReason().map(BetaStopReason::toString).orElse("");
        long in = msg.usage().inputTokens();
        long out = msg.usage().outputTokens();
        long cacheRead = msg.usage().cacheReadInputTokens().orElse(0L);
        String used = msg.model().toString();
        if ("refusal".equals(stop)) return new Reply(null, stop, used, in, out, cacheRead);
        TutorReply reply;
        try {
            reply = msg.content().stream()
                    .flatMap(b -> b.text().stream())
                    .map(t -> t.text())
                    .findFirst()
                    .orElse(null);
        } catch (RuntimeException e) {
            throw new ModelException("unreadable output: " + e.getMessage(), e);
        }
        return new Reply(reply, stop, used, in, out, cacheRead);
    }
}
