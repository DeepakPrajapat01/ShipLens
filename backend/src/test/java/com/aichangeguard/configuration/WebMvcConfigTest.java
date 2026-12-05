package com.aichangeguard.configuration;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.core.Ordered;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.filter.CorsFilter;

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
    @DisplayName("Builds CorsConfigurationSource and registers CorsFilter before JwtAuthenticationFilter")
    void registersCorsFilterWithExpectedOrderAndPolicy() {
        WebMvcConfig config = new WebMvcConfig("https://aiguard-six.vercel.app");
        CorsConfigurationSource source = config.corsConfigurationSource();

        MockHttpServletRequest apiRequest = new MockHttpServletRequest("OPTIONS", "/api/v1/auth/me");
        CorsConfiguration corsConfig = source.getCorsConfiguration(apiRequest);

        assertThat(corsConfig).isNotNull();
        assertThat(corsConfig.getAllowedOriginPatterns()).contains(
                "http://localhost:3000",
                "http://127.0.0.1:3000",
                "https://aiguard-six.vercel.app"
        );
        assertThat(corsConfig.getAllowedMethods()).containsExactlyInAnyOrder(
                "GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"
        );
        assertThat(corsConfig.getAllowedHeaders()).contains("*");
        assertThat(corsConfig.getAllowCredentials()).isTrue();
        assertThat(corsConfig.getMaxAge()).isEqualTo(3600L);

        FilterRegistrationBean<CorsFilter> registration = config.corsFilterRegistration(source);
        assertThat(registration.getFilter()).isInstanceOf(CorsFilter.class);
        assertThat(registration.getOrder()).isEqualTo(Ordered.HIGHEST_PRECEDENCE + 5);
        assertThat(registration.getOrder()).isGreaterThan(Ordered.HIGHEST_PRECEDENCE);
        assertThat(registration.getOrder()).isLessThan(Ordered.HIGHEST_PRECEDENCE + 10);
    }
}
