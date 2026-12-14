package dev.edulive.config;

import dev.edulive.ws.InstructorSocketHandler;
import dev.edulive.ws.StudentSocketHandler;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.socket.config.annotation.EnableWebSocket;
import org.springframework.web.socket.config.annotation.WebSocketConfigurer;
import org.springframework.web.socket.config.annotation.WebSocketHandlerRegistry;
import org.springframework.web.socket.server.standard.ServletServerContainerFactoryBean;

@Configuration
@EnableWebSocket
public class WebSocketConfig implements WebSocketConfigurer {
    private final StudentSocketHandler students;
    private final InstructorSocketHandler instructors;

    public WebSocketConfig(StudentSocketHandler students, InstructorSocketHandler instructors) {
        this.students = students;
        this.instructors = instructors;
    }

    @Override
    public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
        // Tokens, sent as the first message, are the security boundary; VS Code sends no browser Origin.
        registry.addHandler(students, "/ws/student").setAllowedOriginPatterns("*");
        registry.addHandler(instructors, "/ws/instructor").setAllowedOriginPatterns("*");
    }

    @Bean
    public ServletServerContainerFactoryBean createWebSocketContainer() {
        ServletServerContainerFactoryBean c = new ServletServerContainerFactoryBean();
        c.setMaxTextMessageBufferSize(512 * 1024);
        c.setMaxSessionIdleTimeout(5 * 60 * 1000L);
        return c;
    }
}
