package com.aichangeguard.integration.github.service;

import com.aichangeguard.common.error.ChangeGuardException;
import com.aichangeguard.common.error.ErrorCode;
import com.aichangeguard.integration.github.config.GitHubAppProperties;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.security.KeyFactory;
import java.security.NoSuchAlgorithmException;
import java.security.PrivateKey;
import java.security.Signature;
import java.security.spec.InvalidKeySpecException;
import java.security.spec.PKCS8EncodedKeySpec;
import java.time.Instant;
import java.util.Base64;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Generates GitHub App authentication JWTs and manages cached installation tokens.
 *
 * <p>Supports both PKCS#1 (BEGIN RSA PRIVATE KEY) and PKCS#8 (BEGIN PRIVATE KEY) formats.
 * Never exposes or logs private key material or token strings.</p>
 */
@Service
public class GitHubAppTokenService {

    private static final Logger log = LoggerFactory.getLogger(GitHubAppTokenService.class);

    private final GitHubAppProperties properties;
    private final Map<Long, CachedToken> tokenCache = new ConcurrentHashMap<>();

    public GitHubAppTokenService(GitHubAppProperties properties) {
        this.properties = properties;
    }

    /**
     * Generates a signed RS256 JWT for GitHub App authentication.
     * Valid for 10 minutes with 60-second back-dated issuance for clock drift.
     */
    public String createSignedJwt() {
        String pem = properties.getPrivateKeyPem();
        String appId = properties.getAppId();

        if (pem == null || pem.isBlank() || appId == null || appId.isBlank()) {
            log.warn("GitHub App credentials (privateKeyPem or appId) are not configured.");
            return "";
        }

        try {
            PrivateKey privateKey = parsePrivateKey(pem);
            Instant now = Instant.now();
            long iat = now.minusSeconds(60).getEpochSecond();
            long exp = iat + 600; // GitHub requires exp - iat <= 10 minutes (600 seconds)

            String headerJson = "{\"alg\":\"RS256\",\"typ\":\"JWT\"}";
            String payloadJson = String.format("{\"iat\":%d,\"exp\":%d,\"iss\":\"%s\"}", iat, exp, appId);

            Base64.Encoder encoder = Base64.getUrlEncoder().withoutPadding();
            String encodedHeader = encoder.encodeToString(headerJson.getBytes(StandardCharsets.UTF_8));
            String encodedPayload = encoder.encodeToString(payloadJson.getBytes(StandardCharsets.UTF_8));
            String signingInput = encodedHeader + "." + encodedPayload;

            Signature signature = Signature.getInstance("SHA256withRSA");
            signature.initSign(privateKey);
            signature.update(signingInput.getBytes(StandardCharsets.UTF_8));
            byte[] signatureBytes = signature.sign();

            String encodedSignature = encoder.encodeToString(signatureBytes);
            return signingInput + "." + encodedSignature;
        } catch (ChangeGuardException cge) {
            log.error("GitHub App authentication configuration error: {}", cge.getMessage());
            throw cge;
        } catch (Exception e) {
            log.error("Failed to generate GitHub App JWT: {}", e.getMessage());
            throw new ChangeGuardException(ErrorCode.INVALID_REQUEST,
                    "Failed to generate GitHub App authentication token: " + e.getMessage());
        }
    }

    /**
     * Parses an RSA private key from PEM format.
     * Supports both PKCS#1 (BEGIN RSA PRIVATE KEY) and PKCS#8 (BEGIN PRIVATE KEY).
     *
     * @param pem raw PEM string from configuration or file
     * @return initialized RSA PrivateKey
     * @throws ChangeGuardException if the key format is invalid or cannot be decoded
     */
    public PrivateKey parsePrivateKey(String pem) {
        if (pem == null || pem.isBlank()) {
            throw new ChangeGuardException(ErrorCode.INVALID_REQUEST, "GitHub App private key is not configured.");
        }

        String normalized = pem.trim();
        // Strip surrounding quotes if wrapped in .env
        if ((normalized.startsWith("\"") && normalized.endsWith("\"")) ||
                (normalized.startsWith("'") && normalized.endsWith("'"))) {
            normalized = normalized.substring(1, normalized.length() - 1).trim();
        }

        boolean explicitPkcs1 = normalized.contains("BEGIN RSA PRIVATE KEY");

        String cleaned = normalized
                .replace("-----BEGIN PRIVATE KEY-----", "")
                .replace("-----END PRIVATE KEY-----", "")
                .replace("-----BEGIN RSA PRIVATE KEY-----", "")
                .replace("-----END RSA PRIVATE KEY-----", "")
                .replace("\\n", "")
                .replace("\\r", "")
                .replaceAll("\\s+", "");

        if (cleaned.isBlank()) {
            throw new ChangeGuardException(ErrorCode.INVALID_REQUEST, "GitHub App private key PEM body is empty.");
        }

        byte[] keyBytes;
        try {
            keyBytes = Base64.getDecoder().decode(cleaned);
        } catch (IllegalArgumentException e) {
            throw new ChangeGuardException(ErrorCode.INVALID_REQUEST,
                    "GitHub App private key is not valid Base64 encoded PEM.");
        }

        KeyFactory keyFactory;
        try {
            keyFactory = KeyFactory.getInstance("RSA");
        } catch (NoSuchAlgorithmException e) {
            throw new ChangeGuardException(ErrorCode.INTERNAL_SERVER_ERROR, "RSA algorithm unavailable in runtime.");
        }

        if (explicitPkcs1) {
            try {
                byte[] pkcs8Bytes = wrapPkcs1ToPkcs8(keyBytes);
                return keyFactory.generatePrivate(new PKCS8EncodedKeySpec(pkcs8Bytes));
            } catch (Exception e) {
                throw new ChangeGuardException(ErrorCode.INVALID_REQUEST,
                        "Failed to parse PKCS#1 RSA private key: invalid key structure.");
            }
        }

        // Try standard PKCS#8 first
        try {
            return keyFactory.generatePrivate(new PKCS8EncodedKeySpec(keyBytes));
        } catch (InvalidKeySpecException pkcs8Ex) {
            // Attempt wrapping as PKCS#1 if header was absent or auto-detection needed
            try {
                byte[] pkcs8Bytes = wrapPkcs1ToPkcs8(keyBytes);
                return keyFactory.generatePrivate(new PKCS8EncodedKeySpec(pkcs8Bytes));
            } catch (Exception pkcs1Ex) {
                throw new ChangeGuardException(ErrorCode.INVALID_REQUEST,
                        "Invalid RSA private key: failed to parse as either PKCS#8 or PKCS#1 format.");
            }
        }
    }

    /**
     * Converts PKCS#1 RSAPrivateKey DER bytes into PKCS#8 PrivateKeyInfo DER bytes.
     * RFC 5208 PrivateKeyInfo ::= SEQUENCE { version INTEGER (0), privateKeyAlgorithm AlgorithmIdentifier (rsaEncryption), privateKey OCTET STRING }
     */
    private static byte[] wrapPkcs1ToPkcs8(byte[] pkcs1Bytes) {
        // AlgorithmIdentifier for rsaEncryption: 1.2.840.113549.1.1.1 with NULL parameter
        byte[] rsaAlgoId = new byte[]{
                0x30, 0x0D, 0x06, 0x09, 0x2A, (byte) 0x86, 0x48, (byte) 0x86,
                (byte) 0xF7, 0x0D, 0x01, 0x01, 0x01, 0x05, 0x00
        };
        byte[] version = new byte[]{0x02, 0x01, 0x00};

        byte[] octetStringLen = encodeDerLength(pkcs1Bytes.length);
        int totalOctetStringLen = 1 + octetStringLen.length + pkcs1Bytes.length;

        int totalSequenceLen = version.length + rsaAlgoId.length + totalOctetStringLen;
        byte[] sequenceLen = encodeDerLength(totalSequenceLen);

        byte[] result = new byte[1 + sequenceLen.length + totalSequenceLen];
        int offset = 0;
        result[offset++] = 0x30; // SEQUENCE
        System.arraycopy(sequenceLen, 0, result, offset, sequenceLen.length);
        offset += sequenceLen.length;

        System.arraycopy(version, 0, result, offset, version.length);
        offset += version.length;

        System.arraycopy(rsaAlgoId, 0, result, offset, rsaAlgoId.length);
        offset += rsaAlgoId.length;

        result[offset++] = 0x04; // OCTET STRING
        System.arraycopy(octetStringLen, 0, result, offset, octetStringLen.length);
        offset += octetStringLen.length;

        System.arraycopy(pkcs1Bytes, 0, result, offset, pkcs1Bytes.length);
        return result;
    }

    private static byte[] encodeDerLength(int length) {
        if (length < 128) {
            return new byte[]{(byte) length};
        } else if (length < 256) {
            return new byte[]{(byte) 0x81, (byte) length};
        } else if (length < 65536) {
            return new byte[]{(byte) 0x82, (byte) (length >> 8), (byte) length};
        } else if (length < 16777216) {
            return new byte[]{(byte) 0x83, (byte) (length >> 16), (byte) (length >> 8), (byte) length};
        } else {
            return new byte[]{(byte) 0x84, (byte) (length >> 24), (byte) (length >> 16), (byte) (length >> 8), (byte) length};
        }
    }

    /**
     * Retrieves or caches an installation access token.
     */
    public OptionalCachedToken getCachedInstallationToken(Long installationId) {
        if (installationId == null) {
            return OptionalCachedToken.empty();
        }

        CachedToken cached = tokenCache.get(installationId);
        if (cached != null && cached.isValid()) {
            return OptionalCachedToken.of(cached.token());
        }

        return OptionalCachedToken.empty();
    }

    public void cacheInstallationToken(Long installationId, String token, Instant expiresAt) {
        if (installationId != null && token != null && expiresAt != null) {
            tokenCache.put(installationId, new CachedToken(token, expiresAt));
            log.debug("Cached installation token for installation {}", installationId);
        }
    }

    public void evictInstallationToken(Long installationId) {
        if (installationId != null) {
            tokenCache.remove(installationId);
        }
    }

    public void clearCache() {
        tokenCache.clear();
    }

    private record CachedToken(String token, Instant expiresAt) {
        public boolean isValid() {
            // Buffer 5 minutes before expiration
            return expiresAt != null && Instant.now().plusSeconds(300).isBefore(expiresAt);
        }
    }

    public record OptionalCachedToken(boolean isPresent, String token) {
        public static OptionalCachedToken empty() {
            return new OptionalCachedToken(false, null);
        }

        public static OptionalCachedToken of(String token) {
            return new OptionalCachedToken(true, token);
        }

        @Override
        public String toString() {
            return isPresent ? "[REDACTED_TOKEN]" : "[NONE]";
        }
    }
}
