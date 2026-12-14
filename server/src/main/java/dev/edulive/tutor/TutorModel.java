package dev.edulive.tutor;

/** The language model behind the tutor. Tests swap in a scripted one. */
public interface TutorModel {
    /** Whether the server has credentials for the model. Without them the tutor answers 503 ai_off. */
    boolean available();

    Reply complete(String model, String system, String user) throws ModelException;

    /** reply is null when the model refused (stopReason "refusal"). */
    record Reply(TutorReply reply, String stopReason, String model, long inputTokens, long outputTokens, long cacheReadTokens) {
    }

    class ModelException extends Exception {
        public ModelException(String message, Throwable cause) {
            super(message, cause);
        }
    }
}
