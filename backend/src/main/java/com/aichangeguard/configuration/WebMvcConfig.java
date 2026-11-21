package com.aichangeguard.configuration;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.util.StringUtils;
import org.springframework.web.servlet.config.annotation.CorsRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

/**
 * Spring Web MVC Configuration.
 * Configures CORS policy for SaaS frontend development and production integration.
 *
 * <p>Supports configurable frontend origins via {@code CORS_ALLOWED_ORIGINS} environment variable.
 * Preserves local development origins (http://localhost:3000, http://127.0.0.1:3000).
 * Rejects unrestricted wildcard origins when credentials are enabled.</p>
 */
@Configuration
public class WebMvcConfig implements WebMvcConfigurer {

    private static final Logger log = LoggerFactory.getLogger(WebMvcConfig.class);

    private static final List<String> DEFAULT_DEV_ORIGINS = List.of(
            "http://localhost:3000",
            "http://127.0.0.1:3000"
    );

    private final List<String> allowedOriginPatterns;

    public WebMvcConfig(
            @Value("${cors.allowed-origins:${CORS_ALLOWED_ORIGINS:}}") String configuredOrigins
    ) {
        this.allowedOriginPatterns = resolveAllowedOrigins(configuredOrigins);
        log.info("Configured CORS allowed origin patterns: {}", allowedOriginPatterns);
    }

    private List<String> resolveAllowedOrigins(String configuredOrigins) {
        Set<String> origins = new LinkedHashSet<>(DEFAULT_DEV_ORIGINS);

        if (StringUtils.hasText(configuredOrigins)) {
            Arrays.stream(configuredOrigins.split(","))
                    .map(String::trim)
                    .filter(StringUtils::hasText)
                    .forEach(origin -> {
                        validateOriginPattern(origin);
                        origins.add(origin);
                    });
        }

        return Collections.unmodifiableList(new ArrayList<>(origins));
    }

    private void validateOriginPattern(String origin) {
        if ("*".equals(origin) || "*://*".equals(origin)) {
            throw new IllegalArgumentException(
                    "Unrestricted wildcard origin '*' is prohibited when allowCredentials is true. " +
                    "Specify exact domains (e.g. https://my-app.vercel.app) or safely constrained patterns."
            );
        }
    }

    public List<String> getAllowedOriginPatterns() {
        return allowedOriginPatterns;
    }

    @Override
    public void addCorsMappings(CorsRegistry registry) {
        registry.addMapping("/api/**")
                .allowedOriginPatterns(allowedOriginPatterns.toArray(new String[0]))
                .allowedMethods("GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS")
                .allowedHeaders("*")
                .allowCredentials(true)
                .maxAge(3600);
    }
}
