package com.aichangeguard.configuration;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.Ordered;
import org.springframework.util.StringUtils;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;
import org.springframework.web.filter.CorsFilter;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

/**
 * Spring Web CORS Configuration.
 * Configures a servlet-level {@link CorsFilter} for SaaS frontend development and production integration.
 *
 * <p>Registers {@link CorsFilter} at {@code Ordered.HIGHEST_PRECEDENCE + 5} so that CORS preflight
 * requests and CORS response headers (including on early 401/403 responses) are processed after
 * {@link CorrelationIdFilter} and before {@code JwtAuthenticationFilter}.</p>
 *
 * <p>Supports configurable frontend origins via {@code CORS_ALLOWED_ORIGINS} environment variable.
 * Preserves local development origins (http://localhost:3000, http://127.0.0.1:3000).
 * Rejects unrestricted wildcard origins when credentials are enabled.</p>
 */
@Configuration
public class WebMvcConfig {

    private static final Logger log = LoggerFactory.getLogger(WebMvcConfig.class);

    public static final int CORS_FILTER_ORDER = Ordered.HIGHEST_PRECEDENCE + 5;

    private static final List<String> DEFAULT_DEV_ORIGINS = List.of(
            "http://localhost:3000",
            "http://127.0.0.1:3000"
    );

    private static final List<String> ALLOWED_METHODS = List.of(
            "GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"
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

    /**
     * Builds the single-source-of-truth {@link CorsConfigurationSource} for {@code /api/**}.
     */
    @Bean
    public CorsConfigurationSource corsConfigurationSource() {
        CorsConfiguration configuration = new CorsConfiguration();
        configuration.setAllowedOriginPatterns(allowedOriginPatterns);
        configuration.setAllowedMethods(ALLOWED_METHODS);
        configuration.setAllowedHeaders(List.of("*"));
        configuration.setAllowCredentials(true);
        configuration.setMaxAge(3600L);

        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/api/**", configuration);
        return source;
    }

    /**
     * Registers {@link CorsFilter} in the servlet filter chain after {@link CorrelationIdFilter}
     * and before {@code JwtAuthenticationFilter}.
     */
    @Bean
    public FilterRegistrationBean<CorsFilter> corsFilterRegistration(CorsConfigurationSource corsConfigurationSource) {
        FilterRegistrationBean<CorsFilter> registration = new FilterRegistrationBean<>(new CorsFilter(corsConfigurationSource));
        registration.setName("corsFilter");
        registration.setOrder(CORS_FILTER_ORDER);
        registration.addUrlPatterns("/*");
        return registration;
    }
}
