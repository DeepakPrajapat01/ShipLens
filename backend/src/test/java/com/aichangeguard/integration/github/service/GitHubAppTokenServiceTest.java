package com.aichangeguard.integration.github.service;

import com.aichangeguard.common.error.ChangeGuardException;
import com.aichangeguard.common.error.ErrorCode;
import com.aichangeguard.integration.github.config.GitHubAppProperties;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.PrivateKey;
import java.security.Signature;
import java.time.Instant;
import java.util.Base64;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class GitHubAppTokenServiceTest {

    private GitHubAppProperties properties;
    private GitHubAppTokenService tokenService;
    private KeyPair testKeyPair;
    private String pkcs8Pem;
    private String pkcs1Pem;

    @BeforeEach
    void setUp() throws Exception {
        properties = new GitHubAppProperties();
        properties.setAppId("123456");

        // Generate dynamic 2048-bit RSA key for testing
        KeyPairGenerator kpg = KeyPairGenerator.getInstance("RSA");
        kpg.initialize(2048);
        testKeyPair = kpg.generateKeyPair();

        byte[] pkcs8Bytes = testKeyPair.getPrivate().getEncoded();
        pkcs8Pem = "-----BEGIN PRIVATE KEY-----\n" +
                Base64.getMimeEncoder(64, new byte[]{'\n'}).encodeToString(pkcs8Bytes) +
                "\n-----END PRIVATE KEY-----";

        byte[] pkcs1Bytes = extractPkcs1FromPkcs8(pkcs8Bytes);
        pkcs1Pem = "-----BEGIN RSA PRIVATE KEY-----\n" +
                Base64.getMimeEncoder(64, new byte[]{'\n'}).encodeToString(pkcs1Bytes) +
                "\n-----END RSA PRIVATE KEY-----";

        properties.setPrivateKeyPem(pkcs8Pem);
        tokenService = new GitHubAppTokenService(properties);
    }

    @Test
    @DisplayName("Parses standard PKCS#8 RSA private key")
    void parsesPkcs8PrivateKey() throws Exception {
        PrivateKey key = tokenService.parsePrivateKey(pkcs8Pem);
        assertThat(key).isNotNull();
        assertThat(key.getAlgorithm()).isEqualTo("RSA");

        // Verify key can sign data and be verified by public key
        Signature sig = Signature.getInstance("SHA256withRSA");
        sig.initSign(key);
        sig.update("test-content".getBytes(StandardCharsets.UTF_8));
        byte[] signature = sig.sign();

        Signature verifier = Signature.getInstance("SHA256withRSA");
        verifier.initVerify(testKeyPair.getPublic());
        verifier.update("test-content".getBytes(StandardCharsets.UTF_8));
        assertThat(verifier.verify(signature)).isTrue();
    }

    @Test
    @DisplayName("Parses GitHub-generated PKCS#1 RSA private key (BEGIN RSA PRIVATE KEY)")
    void parsesPkcs1PrivateKey() throws Exception {
        PrivateKey key = tokenService.parsePrivateKey(pkcs1Pem);
        assertThat(key).isNotNull();
        assertThat(key.getAlgorithm()).isEqualTo("RSA");

        // Verify key can sign data and be verified by public key
        Signature sig = Signature.getInstance("SHA256withRSA");
        sig.initSign(key);
        sig.update("test-pkcs1-content".getBytes(StandardCharsets.UTF_8));
        byte[] signature = sig.sign();

        Signature verifier = Signature.getInstance("SHA256withRSA");
        verifier.initVerify(testKeyPair.getPublic());
        verifier.update("test-pkcs1-content".getBytes(StandardCharsets.UTF_8));
        assertThat(verifier.verify(signature)).isTrue();
    }

    @Test
    @DisplayName("Parses PKCS#1 key wrapped with quotes and literal \\n escapes from .env")
    void parsesPkcs1WithEscapedNewlines() throws Exception {
        String singleLine = "\"" + pkcs1Pem.replace("\n", "\\n") + "\"";
        PrivateKey key = tokenService.parsePrivateKey(singleLine);
        assertThat(key).isNotNull();
        assertThat(key.getAlgorithm()).isEqualTo("RSA");
    }

    @Test
    @DisplayName("Throws INVALID_REQUEST on invalid/corrupted private key")
    void invalidPrivateKeyThrowsConfigurationError() {
        assertThatThrownBy(() -> tokenService.parsePrivateKey("-----BEGIN PRIVATE KEY-----\nNOT_BASE64!??\n-----END PRIVATE KEY-----"))
                .isInstanceOf(ChangeGuardException.class)
                .satisfies(ex -> {
                    ChangeGuardException cge = (ChangeGuardException) ex;
                    assertThat(cge.getErrorCode()).isEqualTo(ErrorCode.INVALID_REQUEST);
                    assertThat(cge.getMessage()).doesNotContain("NOT_BASE64"); // Never leak key
                });

        assertThatThrownBy(() -> tokenService.parsePrivateKey("-----BEGIN RSA PRIVATE KEY-----\nSGVsbG8gV29ybGQ=\n-----END RSA PRIVATE KEY-----"))
                .isInstanceOf(ChangeGuardException.class)
                .satisfies(ex -> {
                    ChangeGuardException cge = (ChangeGuardException) ex;
                    assertThat(cge.getErrorCode()).isEqualTo(ErrorCode.INVALID_REQUEST);
                });

        assertThatThrownBy(() -> tokenService.parsePrivateKey(null))
                .isInstanceOf(ChangeGuardException.class);

        assertThatThrownBy(() -> tokenService.parsePrivateKey("   "))
                .isInstanceOf(ChangeGuardException.class);
    }

    @Test
    @DisplayName("Generates valid RS256 JWT verifiable by RSA public key")
    void generatesValidJwt() throws Exception {
        String jwt = tokenService.createSignedJwt();

        assertThat(jwt).isNotBlank();
        String[] parts = jwt.split("\\.");
        assertThat(parts).hasSize(3);

        String header = new String(Base64.getUrlDecoder().decode(parts[0]), StandardCharsets.UTF_8);
        assertThat(header).contains("\"alg\":\"RS256\"");
        assertThat(header).contains("\"typ\":\"JWT\"");

        String payload = new String(Base64.getUrlDecoder().decode(parts[1]), StandardCharsets.UTF_8);
        assertThat(payload).contains("\"iss\":\"123456\"");
        assertThat(payload).contains("\"iat\":");
        assertThat(payload).contains("\"exp\":");

        // Cryptographically verify RS256 signature
        String signingInput = parts[0] + "." + parts[1];
        byte[] signatureBytes = Base64.getUrlDecoder().decode(parts[2]);

        Signature verifier = Signature.getInstance("SHA256withRSA");
        verifier.initVerify(testKeyPair.getPublic());
        verifier.update(signingInput.getBytes(StandardCharsets.UTF_8));
        assertThat(verifier.verify(signatureBytes)).isTrue();
    }

    @Test
    @DisplayName("Generates valid JWT using PKCS#1 private key configuration")
    void generatesValidJwtWithPkcs1() throws Exception {
        properties.setPrivateKeyPem(pkcs1Pem);
        String jwt = tokenService.createSignedJwt();

        assertThat(jwt).isNotBlank();
        String[] parts = jwt.split("\\.");
        assertThat(parts).hasSize(3);

        String signingInput = parts[0] + "." + parts[1];
        byte[] signatureBytes = Base64.getUrlDecoder().decode(parts[2]);

        Signature verifier = Signature.getInstance("SHA256withRSA");
        verifier.initVerify(testKeyPair.getPublic());
        verifier.update(signingInput.getBytes(StandardCharsets.UTF_8));
        assertThat(verifier.verify(signatureBytes)).isTrue();
    }

    @Test
    @DisplayName("Caches installation token until near expiry")
    void cachesInstallationToken() {
        Long installationId = 789L;
        tokenService.cacheInstallationToken(installationId, "ghs_test_token_12345", Instant.now().plusSeconds(3600));

        GitHubAppTokenService.OptionalCachedToken token = tokenService.getCachedInstallationToken(installationId);
        assertThat(token.isPresent()).isTrue();
        assertThat(token.token()).isEqualTo("ghs_test_token_12345");
        assertThat(token.toString()).isEqualTo("[REDACTED_TOKEN]"); // Sensitive value masked
    }

    @Test
    @DisplayName("Expired or near-expiry token is not returned (5 minute buffer)")
    void expiredTokenNotReturned() {
        Long installationId = 790L;
        // Expires in 60 seconds (within 300s buffer)
        tokenService.cacheInstallationToken(installationId, "ghs_expiring_token", Instant.now().plusSeconds(60));

        GitHubAppTokenService.OptionalCachedToken token = tokenService.getCachedInstallationToken(installationId);
        assertThat(token.isPresent()).isFalse();
    }

    @Test
    @DisplayName("clearCache flushes cached tokens")
    void clearCacheFlushesTokens() {
        Long installationId = 791L;
        tokenService.cacheInstallationToken(installationId, "ghs_token_to_flush", Instant.now().plusSeconds(3600));
        assertThat(tokenService.getCachedInstallationToken(installationId).isPresent()).isTrue();

        tokenService.clearCache();
        assertThat(tokenService.getCachedInstallationToken(installationId).isPresent()).isFalse();
    }

    /**
     * Extracts PKCS#1 DER bytes from PKCS#8 DER bytes for test setup.
     */
    private static byte[] extractPkcs1FromPkcs8(byte[] pkcs8) {
        int idx = 0;
        if (pkcs8[idx++] != 0x30) throw new IllegalArgumentException("Not SEQUENCE");
        if ((pkcs8[idx] & 0x80) != 0) {
            idx += (pkcs8[idx] & 0x7F) + 1;
        } else {
            idx++;
        }
        idx += 3; // version 02 01 00
        if (pkcs8[idx++] != 0x30) throw new IllegalArgumentException("Not AlgorithmIdentifier");
        if ((pkcs8[idx] & 0x80) != 0) {
            int lenBytes = (pkcs8[idx] & 0x7F);
            idx += 1;
            int algoLen = 0;
            for (int i = 0; i < lenBytes; i++) {
                algoLen = (algoLen << 8) | (pkcs8[idx++] & 0xFF);
            }
            idx += algoLen;
        } else {
            int algoLen = pkcs8[idx++];
            idx += algoLen;
        }
        if (pkcs8[idx++] != 0x04) throw new IllegalArgumentException("Not OCTET STRING");
        int octetLen = 0;
        if ((pkcs8[idx] & 0x80) != 0) {
            int lenBytes = (pkcs8[idx] & 0x7F);
            idx += 1;
            for (int i = 0; i < lenBytes; i++) {
                octetLen = (octetLen << 8) | (pkcs8[idx++] & 0xFF);
            }
        } else {
            octetLen = pkcs8[idx++];
        }
        byte[] pkcs1 = new byte[octetLen];
        System.arraycopy(pkcs8, idx, pkcs1, 0, octetLen);
        return pkcs1;
    }
}
