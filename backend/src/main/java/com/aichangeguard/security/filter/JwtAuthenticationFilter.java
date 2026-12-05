package com.aichangeguard.security.filter;

import com.aichangeguard.common.error.ChangeGuardException;
import com.aichangeguard.common.error.ErrorCode;
import com.aichangeguard.common.error.ErrorResponse;
import com.aichangeguard.configuration.CorrelationIdFilter;
import com.aichangeguard.security.context.SecurityContext;
import com.aichangeguard.security.context.UserPrincipal;
import com.aichangeguard.security.service.JwtTokenService;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.cors.CorsUtils;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;

/**
 * Filter extracting and validating JWT Bearer tokens from the Authorization HTTP header.
 * Enforces role-based authorization for administrative routes and strict authentication for profile/session routes.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 10)
public class JwtAuthenticationFilter extends OncePerRequestFilter {

    private static final Logger log = LoggerFactory.getLogger(JwtAuthenticationFilter.class);

    private final JwtTokenService jwtTokenService;
    private final ObjectMapper objectMapper;

    public JwtAuthenticationFilter(JwtTokenService jwtTokenService, ObjectMapper objectMapper) {
        this.jwtTokenService = jwtTokenService;
        this.objectMapper = objectMapper;
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        return CorsUtils.isPreFlightRequest(request);
    }

    @Override
    protected void doFilterInternal(
            HttpServletRequest request,
            HttpServletResponse response,
            FilterChain filterChain
    ) throws ServletException, IOException {
        String authHeader = request.getHeader("Authorization");
        String path = request.getRequestURI();

        try {
            if (authHeader != null && authHeader.startsWith("Bearer ")) {
                String token = authHeader.substring(7).trim();
                try {
                    JwtTokenService.TokenClaims claims = jwtTokenService.validateAccessToken(token);
                    UserPrincipal principal = new UserPrincipal(claims.userId(), claims.email(), claims.role());
                    SecurityContext.setPrincipal(principal);
                    log.debug("Authenticated user {} ({}) for request {}", principal.email(), principal.role(), path);
                } catch (ChangeGuardException e) {
                    writeError(response, e.getErrorCode().getHttpStatus().value(), e.getErrorCode().getCode(), e.getMessage());
                    return;
                }
            } else if (isStrictlyProtectedPath(path)) {
                writeError(response, HttpServletResponse.SC_UNAUTHORIZED, ErrorCode.UNAUTHORIZED.getCode(), "Authentication required for this resource");
                return;
            }

            // Role-based access enforcement for admin endpoints
            if (path.startsWith("/api/v1/admin/")) {
                var principalOpt = SecurityContext.getPrincipal();
                if (principalOpt.isEmpty() || !principalOpt.get().isAdmin()) {
                    writeError(response, HttpServletResponse.SC_FORBIDDEN, ErrorCode.FORBIDDEN.getCode(), "Administrative privileges required");
                    return;
                }
            }

            filterChain.doFilter(request, response);
        } finally {
            SecurityContext.clear();
        }
    }

    private boolean isStrictlyProtectedPath(String path) {
        return path.equals("/api/v1/auth/me")
                || path.equals("/api/v1/auth/logout")
                || path.startsWith("/api/v1/admin/")
                || path.equals("/api/v1/integrations/github/status")
                || path.equals("/api/v1/integrations/github/install-url")
                || path.equals("/api/v1/integrations/github/verify")
                || path.startsWith("/api/v1/integrations/github/installations/");
    }

    private void writeError(HttpServletResponse response, int status, String code, String message) throws IOException {
        response.setStatus(status);
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        String correlationId = MDC.get(CorrelationIdFilter.MDC_CORRELATION_ID_KEY);
        ErrorResponse errorResponse = ErrorResponse.of(code, message, correlationId != null ? correlationId : "none");
        response.getWriter().write(objectMapper.writeValueAsString(errorResponse));
    }
}

