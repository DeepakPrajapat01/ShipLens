package com.aichangeguard.security.service;

import com.aichangeguard.common.error.ChangeGuardException;
import com.aichangeguard.common.error.ErrorCode;
import com.aichangeguard.security.model.UserRole;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.Base64;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Service generating and validating cryptographically signed HMAC-SHA256 access tokens
 * and high-entropy refresh tokens.
 */
@Service
public class JwtTokenService {

    private static final Logger log = LoggerFactory.getLogger(JwtTokenService.class);

    public static final long ACCESS_TOKEN_VALIDITY_SECONDS = 900; // 15 minutes
    public static final long REFRESH_TOKEN_VALIDITY_SECONDS = 604800; // 7 days

    private final byte[] secretKeyBytes;
    private final ObjectMapper objectMapper;
    private final SecureRandom secureRandom = new SecureRandom();
    private final Set<String> revokedTokenSignatures = ConcurrentHashMap.newKeySet();

    public record TokenClaims(
            String userId,
            String email,
            UserRole role,
            Instant issuedAt,
            Instant expiresAt
    ) {}

    public JwtTokenService(
            @Value("${changeguard.security.jwt.secret:ai-changeguard-default-dev-secret-key-must-be-at-least-256-bits-long}") String secret,
            ObjectMapper objectMapper
    ) {
        this.secretKeyBytes = secret.getBytes(StandardCharsets.UTF_8);
        this.objectMapper = objectMapper;
    }

    /**
     * Creates a signed JWT access token.
     */
    public String createAccessToken(String userId, String email, UserRole role) {
        Instant now = Instant.now();
        Instant exp = now.plusSeconds(ACCESS_TOKEN_VALIDITY_SECONDS);

        String headerJson = "{\"alg\":\"HS256\",\"typ\":\"JWT\"}";
        String payloadJson = String.format(
                "{\"sub\":\"%s\",\"email\":\"%s\",\"role\":\"%s\",\"iat\":%d,\"exp\":%d}",
                escapeJson(userId), escapeJson(email), role.name(), now.getEpochSecond(), exp.getEpochSecond()
        );

        Base64.Encoder encoder = Base64.getUrlEncoder().withoutPadding();
        String encodedHeader = encoder.encodeToString(headerJson.getBytes(StandardCharsets.UTF_8));
        String encodedPayload = encoder.encodeToString(payloadJson.getBytes(StandardCharsets.UTF_8));
        String contentToSign = encodedHeader + "." + encodedPayload;

        String signature = sign(contentToSign);
        return contentToSign + "." + signature;
    }

    /**
     * Validates an access token and returns its claims.
     */
    public TokenClaims validateAccessToken(String token) {
        if (token == null || token.isBlank()) {
            throw new ChangeGuardException(ErrorCode.UNAUTHORIZED, "Missing authentication token");
        }

        String[] parts = token.split("\\.");
        if (parts.length != 3) {
            throw new ChangeGuardException(ErrorCode.UNAUTHORIZED, "Malformed authentication token format");
        }

        String contentToSign = parts[0] + "." + parts[1];
        String signature = parts[2];

        // Check if token signature has been revoked on logout
        if (revokedTokenSignatures.contains(signature)) {
            throw new ChangeGuardException(ErrorCode.UNAUTHORIZED, "Authentication token has been revoked");
        }

        String expectedSignature = sign(contentToSign);
        if (!MessageDigest.isEqual(signature.getBytes(StandardCharsets.UTF_8), expectedSignature.getBytes(StandardCharsets.UTF_8))) {
            throw new ChangeGuardException(ErrorCode.UNAUTHORIZED, "Invalid authentication token signature");
        }

        try {
            byte[] payloadBytes = Base64.getUrlDecoder().decode(parts[1]);
            JsonNode jsonNode = objectMapper.readTree(payloadBytes);

            long expSeconds = jsonNode.get("exp").asLong();
            Instant exp = Instant.ofEpochSecond(expSeconds);
            if (Instant.now().isAfter(exp)) {
                throw new ChangeGuardException(ErrorCode.UNAUTHORIZED, "Authentication token has expired");
            }

            String userId = jsonNode.get("sub").asText();
            String email = jsonNode.get("email").asText();
            UserRole role = UserRole.valueOf(jsonNode.get("role").asText());
            Instant iat = Instant.ofEpochSecond(jsonNode.get("iat").asLong());

            return new TokenClaims(userId, email, role, iat, exp);
        } catch (ChangeGuardException e) {
            throw e;
        } catch (Exception e) {
            log.warn("Token payload decoding error: {}", e.getMessage());
            throw new ChangeGuardException(ErrorCode.UNAUTHORIZED, "Invalid authentication token payload");
        }
    }

    /**
     * Generates a cryptographically strong 64-character hex refresh token.
     */
    public String generateRefreshToken() {
        byte[] randomBytes = new byte[32];
        secureRandom.nextBytes(randomBytes);
        StringBuilder sb = new StringBuilder();
        for (byte b : randomBytes) {
            sb.append(String.format("%02x", b));
        }
        return sb.toString();
    }

    /**
     * Computes a SHA-256 hash of a refresh token for safe database persistence.
     */
    public String hashRefreshToken(String refreshToken) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] hash = digest.digest(refreshToken.getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder();
            for (byte b : hash) {
                sb.append(String.format("%02x", b));
            }
            return sb.toString();
        } catch (Exception e) {
            throw new RuntimeException("SHA-256 digest unavailable", e);
        }
    }

    /**
     * Revokes an access token by recording its signature in the revoked set.
     */
    public void revokeAccessToken(String token) {
        if (token == null) return;
        String[] parts = token.split("\\.");
        if (parts.length == 3) {
            revokedTokenSignatures.add(parts[2]);
        }
    }

    private String sign(String content) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            SecretKeySpec keySpec = new SecretKeySpec(secretKeyBytes, "HmacSHA256");
            mac.init(keySpec);
            byte[] signedBytes = mac.doFinal(content.getBytes(StandardCharsets.UTF_8));
            return Base64.getUrlEncoder().withoutPadding().encodeToString(signedBytes);
        } catch (Exception e) {
            throw new RuntimeException("HMAC-SHA256 signing failed", e);
        }
    }

    private String escapeJson(String input) {
        if (input == null) return "";
        return input.replace("\\", "\\\\").replace("\"", "\\\"");
    }
}

