package com.aichangeguard.security.api;

import com.aichangeguard.common.error.ChangeGuardException;
import com.aichangeguard.common.error.ErrorCode;
import com.aichangeguard.security.context.SecurityContext;
import com.aichangeguard.security.context.UserPrincipal;
import com.aichangeguard.security.model.AuthResponse;
import com.aichangeguard.security.model.LoginRequest;
import com.aichangeguard.security.model.RefreshTokenRequest;
import com.aichangeguard.security.model.RegisterRequest;
import com.aichangeguard.security.model.UserProfileResponse;
import com.aichangeguard.security.service.AuthService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.net.URI;
import java.util.Map;

/**
 * Controller exposing authentication endpoints for registration, login, token refresh,
 * logout, and authenticated user identity retrieval.
 */
@RestController
@RequestMapping("/api/v1/auth")
public class AuthController {

    private final AuthService authService;

    public AuthController(AuthService authService) {
        this.authService = authService;
    }

    /**
     * Registers a new user account and returns JWT credentials.
     */
    @PostMapping(value = "/register", consumes = "application/json", produces = "application/json")
    public ResponseEntity<AuthResponse> register(@Valid @RequestBody RegisterRequest request) {
        AuthResponse response = authService.register(request);
        URI location = URI.create("/api/v1/auth/me");
        return ResponseEntity.status(HttpStatus.CREATED).location(location).body(response);
    }

    /**
     * Authenticates an existing user and returns access and refresh tokens.
     */
    @PostMapping(value = "/login", consumes = "application/json", produces = "application/json")
    public ResponseEntity<AuthResponse> login(
            @Valid @RequestBody LoginRequest request,
            HttpServletRequest servletRequest
    ) {
        String clientIp = servletRequest.getRemoteAddr();
        AuthResponse response = authService.login(request, clientIp);
        return ResponseEntity.ok(response);
    }

    /**
     * Rotates refresh tokens and issues a new access token.
     */
    @PostMapping(value = "/refresh", consumes = "application/json", produces = "application/json")
    public ResponseEntity<AuthResponse> refresh(@Valid @RequestBody RefreshTokenRequest request) {
        AuthResponse response = authService.refresh(request.refreshToken());
        return ResponseEntity.ok(response);
    }

    /**
     * Logs out the user and invalidates tokens.
     */
    @PostMapping("/logout")
    public ResponseEntity<Map<String, String>> logout(
            @RequestHeader(value = "Authorization", required = false) String authHeader,
            @RequestBody(required = false) RefreshTokenRequest request
    ) {
        String accessToken = (authHeader != null && authHeader.startsWith("Bearer "))
                ? authHeader.substring(7).trim()
                : null;
        String refreshToken = request != null ? request.refreshToken() : null;

        authService.logout(accessToken, refreshToken);
        return ResponseEntity.ok(Map.of("message", "Logged out successfully"));
    }

    /**
     * Retrieves the profile and authorization details of the currently authenticated user.
     */
    @GetMapping(value = "/me", produces = "application/json")
    public ResponseEntity<UserProfileResponse> getCurrentUser() {
        UserPrincipal principal = SecurityContext.getPrincipal()
                .orElseThrow(() -> new ChangeGuardException(ErrorCode.UNAUTHORIZED, "Authentication required"));

        return ResponseEntity.ok(authService.getProfile(principal.id()));
    }
}

