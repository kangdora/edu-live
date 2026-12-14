package dev.edulive;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;
import org.springframework.scheduling.annotation.EnableScheduling;

/** edu-live class server (M2): rooms, class events over WebSocket, the instructor dashboard and the AI tutor. */
@SpringBootApplication
@ConfigurationPropertiesScan
@EnableScheduling
public class EduLiveApplication {
    public static void main(String[] args) {
        SpringApplication.run(EduLiveApplication.class, args);
    }
}
