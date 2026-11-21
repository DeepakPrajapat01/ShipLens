package com.aichangeguard.security.service;

import com.aichangeguard.common.error.ChangeGuardException;
import com.aichangeguard.common.error.ErrorCode;
import com.aichangeguard.security.model.AuthResponse;
import com.aichangeguard.security.model.LoginRequest;
import com.aichangeguard.security.model.RegisterRequest;
import com.aichangeguard.security.model.User;
import com.aichangeguard.security.model.UserProfileResponse;
import com.aichangeguard.security.model.UserRole;
import com.aichangeguard.security.store.RefreshTokenStore;
import com.aichangeguard.security.store.UserStore;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.UUID;

/**
 * Service managing user registration, authentication, token rotation, and profile retrieval.
 */
@Service
public class AuthService {

    private static final Logger log = LoggerFactory.getLogger(AuthService.class);

    private final UserStore userStore;
    private final RefreshTokenStore refreshTokenStore;
    private final PasswordService passwordService;
    private final JwtTokenService jwtTokenService;
    private final BruteForceProtectionService bruteForceService;

    public AuthService(
            UserStore userStore,
            RefreshTokenStore refreshTokenStore,
            PasswordService passwordService,
            JwtTokenService jwtTokenService,
            BruteForceProtectionService bruteForceService
    ) {
        this.userStore = userStore;
        this.refreshTokenStore = refreshTokenStore;
        this.passwordService = passwordService;
        this.jwtTokenService = jwtTokenService;
        this.bruteForceService = bruteForceService;
    }

    /**
     * Registers a new user account with BCrypt password hashing.
     */
    public AuthResponse register(RegisterRequest request) {
        String normalizedEmail = request.email().trim().toLowerCase();

        if (userStore.existsByEmail(normalizedEmail)) {
            throw new ChangeGuardException(
                    ErrorCode.INVALID_REQUEST,
                    "An account with this email address already exists"
            );
        }

        String userId = "usr-" + UUID.randomUUID().toString().substring(0, 8);
        Instant now = Instant.now();
        String hashedPassword = passwordService.hash(request.password());

        User user = new User(
                userId,
                normalizedEmail,
                hashedPassword,
                request.displayName().trim(),
                UserRole.ROLE_USER,
                true,
                now,
                now
        );

        userStore.save(user);
        log.info("Registered new user account: id={}, email='{}'", userId, normalizedEmail);

        return createAuthResponse(user);
    }

    /**
     * Authenticates an existing user and returns access/refresh tokens.
     */
    public AuthResponse login(LoginRequest request, String ipAddress) {
        String normalizedEmail = request.email().trim().toLowerCase();

        // 1. Check brute force lockout
        bruteForceService.checkLockout(normalizedEmail);

        // 2. Validate user and credentials
        User user = userStore.findByEmail(normalizedEmail)
                .orElse(null);

        if (user == null || !passwordService.matches(request.password(), user.passwordHash())) {
            bruteForceService.recordFailure(normalizedEmail, ipAddress);
            log.warn("Failed login attempt for email '{}'", normalizedEmail);
            throw new ChangeGuardException(ErrorCode.UNAUTHORIZED, "Invalid email address or password");
        }

        if (!user.isActive()) {
            throw new ChangeGuardException(ErrorCode.FORBIDDEN, "Account has been deactivated");
        }

        // 3. Clear brute-force counter on success
        bruteForceService.recordSuccess(normalizedEmail, ipAddress);
        log.info("User logged in successfully: id={}, email='{}'", user.id(), normalizedEmail);

        return createAuthResponse(user);
    }

    /**
     * Refreshes an expired access token using a valid, non-revoked refresh token.
     * Enforces single-use refresh token rotation.
     */
    public AuthResponse refresh(String rawRefreshToken) {
        if (rawRefreshToken == null || rawRefreshToken.isBlank()) {
            throw new ChangeGuardException(ErrorCode.UNAUTHORIZED, "Missing refresh token");
        }

        String tokenHash = jwtTokenService.hashRefreshToken(rawRefreshToken);
        var tokenRecord = refreshTokenStore.findValidToken(tokenHash)
                .orElseThrow(() -> new ChangeGuardException(
                        ErrorCode.UNAUTHORIZED,
                        "Invalid or expired refresh token"
                ));

        User user = userStore.findById(tokenRecord.userId())
                .orElseThrow(() -> new ChangeGuardException(
                        ErrorCode.UNAUTHORIZED,
                        "User account associated with this token no longer exists"
                ));

        if (!user.isActive()) {
            throw new ChangeGuardException(ErrorCode.FORBIDDEN, "Account has been deactivated");
        }

        // Rotate: Revoke the old refresh token
        refreshTokenStore.revokeToken(tokenHash);

        // Issue new access token and new rotated refresh token
        return createAuthResponse(user);
    }

    /**
     * Logs out a user by invalidating the access token and revoking the refresh token.
     */
    public void logout(String accessToken, String rawRefreshToken) {
        if (accessToken != null && !accessToken.isBlank()) {
            jwtTokenService.revokeAccessToken(accessToken);
        }

        if (rawRefreshToken != null && !rawRefreshToken.isBlank()) {
            String tokenHash = jwtTokenService.hashRefreshToken(rawRefreshToken);
            refreshTokenStore.revokeToken(tokenHash);
        }

        log.info("User logged out successfully");
    }

    /**
     * Retrieves the profile of an authenticated user.
     */
    public UserProfileResponse getProfile(String userId) {
        return userStore.findById(userId)
                .map(User::toProfile)
                .orElseThrow(() -> new ChangeGuardException(
                        ErrorCode.RESOURCE_NOT_FOUND,
                        "User not found: " + userId
                ));
    }

    private AuthResponse createAuthResponse(User user) {
        String accessToken = jwtTokenService.createAccessToken(user.id(), user.email(), user.role());
        String refreshToken = jwtTokenService.generateRefreshToken();
        String refreshTokenHash = jwtTokenService.hashRefreshToken(refreshToken);

        Instant expiresAt = Instant.now().plusSeconds(JwtTokenService.REFRESH_TOKEN_VALIDITY_SECONDS);
        String tokenId = "tok-" + UUID.randomUUID().toString().substring(0, 8);
        refreshTokenStore.saveToken(tokenId, user.id(), refreshTokenHash, expiresAt);

        return new AuthResponse(
                accessToken,
                refreshToken,
                "Bearer",
                JwtTokenService.ACCESS_TOKEN_VALIDITY_SECONDS,
                user.toProfile()
        );
    }
}

