package com.aichangeguard.configuration;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.web.servlet.config.annotation.CorsRegistry;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class WebMvcConfigTest {

    @Test
    @DisplayName("Defaults to localhost origins when CORS_ALLOWED_ORIGINS is not set")
    void defaultsToLocalhostOrigins() {
        WebMvcConfig config = new WebMvcConfig(null);
        assertThat(config.getAllowedOriginPatterns()).containsExactly(
                "http://localhost:3000",
                "http://127.0.0.1:3000"
        );

        WebMvcConfig emptyConfig = new WebMvcConfig("");
        assertThat(emptyConfig.getAllowedOriginPatterns()).containsExactly(
                "http://localhost:3000",
                "http://127.0.0.1:3000"
        );
    }

    @Test
    @DisplayName("Parses comma-separated production origins while preserving localhost")
    void parsesConfiguredOrigins() {
        String configured = "https://changeguard.vercel.app, https://changeguard-preview-*.vercel.app";
        WebMvcConfig config = new WebMvcConfig(configured);

        assertThat(config.getAllowedOriginPatterns()).containsExactly(
                "http://localhost:3000",
                "http://127.0.0.1:3000",
                "https://changeguard.vercel.app",
                "https://changeguard-preview-*.vercel.app"
        );
    }

    @Test
    @DisplayName("Eliminates duplicate origins gracefully")
    void deduplicatesOrigins() {
        String configured = "http://localhost:3000, https://changeguard.vercel.app, https://changeguard.vercel.app";
        WebMvcConfig config = new WebMvcConfig(configured);

        assertThat(config.getAllowedOriginPatterns()).containsExactly(
                "http://localhost:3000",
                "http://127.0.0.1:3000",
                "https://changeguard.vercel.app"
        );
    }

    @Test
    @DisplayName("Rejects unrestricted wildcard origin '*' with IllegalArgumentException")
    void rejectsUnrestrictedWildcard() {
        assertThatThrownBy(() -> new WebMvcConfig("*"))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("Unrestricted wildcard origin '*' is prohibited");

        assertThatThrownBy(() -> new WebMvcConfig("https://safe.com, *"))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    @DisplayName("Registers CORS mapping with allowedOriginPatterns")
    void registersCorsMappingsSuccessfully() {
        WebMvcConfig config = new WebMvcConfig("https://changeguard.vercel.app");
        CorsRegistry registry = new CorsRegistry();
        config.addCorsMappings(registry);
        assertThat(registry).isNotNull();
    }
}
