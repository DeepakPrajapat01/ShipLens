package com.aichangeguard.security.api;

import com.aichangeguard.repository.model.RegisterRepositoryRequest;
import com.aichangeguard.repository.service.RepositoryManagementService;
import com.aichangeguard.repository.store.ManagedRepositoryStore;
import com.aichangeguard.security.context.SecurityContext;
import com.aichangeguard.security.context.UserPrincipal;
import com.aichangeguard.security.model.LoginRequest;
import com.aichangeguard.security.model.RefreshTokenRequest;
import com.aichangeguard.security.model.RegisterRequest;
import com.aichangeguard.security.model.User;
import com.aichangeguard.security.model.UserRole;
import com.aichangeguard.security.service.BruteForceProtectionService;
import com.aichangeguard.security.service.JwtTokenService;
import com.aichangeguard.security.service.PasswordService;
import com.aichangeguard.security.store.RefreshTokenStore;
import com.aichangeguard.security.store.UserStore;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class AuthControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private UserStore userStore;

    @Autowired
    private RefreshTokenStore refreshTokenStore;

    @Autowired
    private BruteForceProtectionService bruteForceService;

    @Autowired
    private JwtTokenService jwtTokenService;

    @Autowired
    private PasswordService passwordService;

    @Autowired
    private ManagedRepositoryStore repositoryStore;

    @Autowired
    private RepositoryManagementService repositoryService;

    @TempDir
    Path tempDir;

    @BeforeEach
    void setUp() {
        userStore.clear();
        refreshTokenStore.clear();
        bruteForceService.clear();
        repositoryStore.clear();
        SecurityContext.clear();
    }

    @Test
    @DisplayName("User registration succeeds and returns JWT credentials")
    void registerSuccess() throws Exception {
        RegisterRequest request = new RegisterRequest("alice@example.com", "Password123!", "Alice Developer");

        mockMvc.perform(post("/api/v1/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isCreated())
                .andExpect(header().exists("Location"))
                .andExpect(jsonPath("$.accessToken").isString())
                .andExpect(jsonPath("$.refreshToken").isString())
                .andExpect(jsonPath("$.tokenType").value("Bearer"))
                .andExpect(jsonPath("$.user.email").value("alice@example.com"))
                .andExpect(jsonPath("$.user.displayName").value("Alice Developer"))
                .andExpect(jsonPath("$.user.role").value("ROLE_USER"));
    }

    @Test
    @DisplayName("Registration rejects duplicate email addresses")
    void registerDuplicateEmailFails() throws Exception {
        RegisterRequest request = new RegisterRequest("duplicate@example.com", "Password123!", "First User");
        mockMvc.perform(post("/api/v1/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isCreated());

        RegisterRequest duplicate = new RegisterRequest("duplicate@example.com", "DifferentPassword!", "Second User");
        mockMvc.perform(post("/api/v1/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(duplicate)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
    }

    @Test
    @DisplayName("User login succeeds with correct credentials")
    void loginSuccess() throws Exception {
        // Create user
        User user = new User("usr-bob", "bob@example.com", passwordService.hash("Secret1234"), "Bob", UserRole.ROLE_USER, true, Instant.now(), Instant.now());
        userStore.save(user);

        LoginRequest loginRequest = new LoginRequest("bob@example.com", "Secret1234");
        mockMvc.perform(post("/api/v1/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(loginRequest)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.accessToken").isString())
                .andExpect(jsonPath("$.refreshToken").isString())
                .andExpect(jsonPath("$.user.email").value("bob@example.com"));
    }

    @Test
    @DisplayName("Login rejects invalid credentials with 401")
    void loginInvalidCredentials() throws Exception {
        User user = new User("usr-carol", "carol@example.com", passwordService.hash("ValidPass1"), "Carol", UserRole.ROLE_USER, true, Instant.now(), Instant.now());
        userStore.save(user);

        LoginRequest badRequest = new LoginRequest("carol@example.com", "WrongPassword!");
        mockMvc.perform(post("/api/v1/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(badRequest)))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));
    }

    @Test
    @DisplayName("Brute-force protection locks out account after 5 consecutive failures")
    void bruteForceLockout() throws Exception {
        User user = new User("usr-victim", "victim@example.com", passwordService.hash("GoodPassword"), "Victim", UserRole.ROLE_USER, true, Instant.now(), Instant.now());
        userStore.save(user);

        LoginRequest badRequest = new LoginRequest("victim@example.com", "BadPassword");

        // 5 consecutive failed attempts
        for (int i = 0; i < 5; i++) {
            mockMvc.perform(post("/api/v1/auth/login")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(badRequest)))
                    .andExpect(status().isUnauthorized());
        }

        // 6th attempt is locked out (403 Forbidden)
        mockMvc.perform(post("/api/v1/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(badRequest)))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString("temporarily locked")));
    }

    @Test
    @DisplayName("Protected endpoint GET /api/v1/auth/me returns 401 without Bearer token")
    void getMeUnauthenticatedFails() throws Exception {
        mockMvc.perform(get("/api/v1/auth/me"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));
    }

    @Test
    @DisplayName("Protected endpoint GET /api/v1/auth/me returns user profile with valid Bearer token")
    void getMeAuthenticatedSuccess() throws Exception {
        User user = new User("usr-david", "david@example.com", passwordService.hash("Pass12345"), "David", UserRole.ROLE_USER, true, Instant.now(), Instant.now());
        userStore.save(user);
        String token = jwtTokenService.createAccessToken(user.id(), user.email(), user.role());

        mockMvc.perform(get("/api/v1/auth/me")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value("usr-david"))
                .andExpect(jsonPath("$.email").value("david@example.com"))
                .andExpect(jsonPath("$.displayName").value("David"));
    }

    @Test
    @DisplayName("Protected endpoint rejects malformed or invalid Bearer tokens with 401")
    void invalidTokenRejected() throws Exception {
        mockMvc.perform(get("/api/v1/auth/me")
                        .header("Authorization", "Bearer this.is.an.invalid.token"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));
    }

    @Test
    @DisplayName("Refresh token rotation issues new access and refresh tokens")
    void refreshTokenSuccess() throws Exception {
        RegisterRequest registerRequest = new RegisterRequest("eve@example.com", "Password123!", "Eve");
        String regResponse = mockMvc.perform(post("/api/v1/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(registerRequest)))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();

        JsonNode json = objectMapper.readTree(regResponse);
        String originalRefreshToken = json.get("refreshToken").asText();

        // Refresh tokens
        RefreshTokenRequest refreshReq = new RefreshTokenRequest(originalRefreshToken);
        String refreshResponse = mockMvc.perform(post("/api/v1/auth/refresh")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(refreshReq)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.accessToken").isString())
                .andExpect(jsonPath("$.refreshToken").isString())
                .andReturn().getResponse().getContentAsString();

        String newRefreshToken = objectMapper.readTree(refreshResponse).get("refreshToken").asText();

        // Verify old refresh token is revoked
        mockMvc.perform(post("/api/v1/auth/refresh")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new RefreshTokenRequest(originalRefreshToken))))
                .andExpect(status().isUnauthorized());

        // Verify new refresh token works
        mockMvc.perform(post("/api/v1/auth/refresh")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new RefreshTokenRequest(newRefreshToken))))
                .andExpect(status().isOk());
    }

    @Test
    @DisplayName("Logout invalidates access and refresh tokens")
    void logoutInvalidatesTokens() throws Exception {
        User user = new User("usr-frank", "frank@example.com", passwordService.hash("Pass12345"), "Frank", UserRole.ROLE_USER, true, Instant.now(), Instant.now());
        userStore.save(user);

        String accessToken = jwtTokenService.createAccessToken(user.id(), user.email(), user.role());
        String rawRefreshToken = jwtTokenService.generateRefreshToken();
        refreshTokenStore.saveToken("tok-f", user.id(), jwtTokenService.hashRefreshToken(rawRefreshToken), Instant.now().plusSeconds(3600));

        // Call logout
        mockMvc.perform(post("/api/v1/auth/logout")
                        .header("Authorization", "Bearer " + accessToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new RefreshTokenRequest(rawRefreshToken))))
                .andExpect(status().isOk());

        // Verify access token is now rejected
        mockMvc.perform(get("/api/v1/auth/me")
                        .header("Authorization", "Bearer " + accessToken))
                .andExpect(status().isUnauthorized());

        // Verify refresh token is now rejected
        mockMvc.perform(post("/api/v1/auth/refresh")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new RefreshTokenRequest(rawRefreshToken))))
                .andExpect(status().isUnauthorized());
    }

    @Test
    @DisplayName("Role-based authorization: ROLE_USER forbidden from admin endpoints, ROLE_ADMIN allowed")
    void roleBasedAuthorization() throws Exception {
        // User with ROLE_USER
        User standardUser = new User("usr-std", "user@example.com", passwordService.hash("Pass1234"), "User", UserRole.ROLE_USER, true, Instant.now(), Instant.now());
        userStore.save(standardUser);
        String userToken = jwtTokenService.createAccessToken(standardUser.id(), standardUser.email(), standardUser.role());

        // Standard user gets 403 Forbidden
        mockMvc.perform(get("/api/v1/admin/users")
                        .header("Authorization", "Bearer " + userToken))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));

        // Admin with ROLE_ADMIN
        User adminUser = new User("usr-adm", "admin@example.com", passwordService.hash("AdminPass1"), "Admin", UserRole.ROLE_ADMIN, true, Instant.now(), Instant.now());
        userStore.save(adminUser);
        String adminToken = jwtTokenService.createAccessToken(adminUser.id(), adminUser.email(), adminUser.role());

        // Admin user gets 200 OK
        mockMvc.perform(get("/api/v1/admin/users")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$").isArray());
    }

    @Test
    @DisplayName("Resource ownership: User cannot view or delete another user's private repository")
    void resourceOwnershipEnforcement() throws Exception {
        Path repoPath = Files.createDirectories(tempDir.resolve("owned-repo"));
        Files.writeString(repoPath.resolve("pom.xml"), "<project><modelVersion>4.0.0</modelVersion><artifactId>owned-repo</artifactId></project>");

        // User A
        User userA = new User("usr-owner-a", "owner-a@example.com", passwordService.hash("Pass1234"), "Owner A", UserRole.ROLE_USER, true, Instant.now(), Instant.now());
        userStore.save(userA);
        String tokenA = jwtTokenService.createAccessToken(userA.id(), userA.email(), userA.role());

        // User B
        User userB = new User("usr-intruder-b", "intruder-b@example.com", passwordService.hash("Pass1234"), "Intruder B", UserRole.ROLE_USER, true, Instant.now(), Instant.now());
        userStore.save(userB);
        String tokenB = jwtTokenService.createAccessToken(userB.id(), userB.email(), userB.role());

        // User A registers repository
        RegisterRepositoryRequest reg = new RegisterRepositoryRequest("User A Private Service", repoPath.toString(), "main", "Private");
        String createdJson = mockMvc.perform(post("/api/v1/repositories")
                        .header("Authorization", "Bearer " + tokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(reg)))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();

        String repoId = objectMapper.readTree(createdJson).get("id").asText();

        // User A can access it
        mockMvc.perform(get("/api/v1/repositories/" + repoId)
                        .header("Authorization", "Bearer " + tokenA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(repoId));

        // User B attempting to access User A's repository receives 404 Not Found (non-disclosure)
        mockMvc.perform(get("/api/v1/repositories/" + repoId)
                        .header("Authorization", "Bearer " + tokenB))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("RESOURCE_NOT_FOUND"));

        // User B attempting to delete User A's repository receives 404 Not Found (non-disclosure)
        mockMvc.perform(delete("/api/v1/repositories/" + repoId)
                        .header("Authorization", "Bearer " + tokenB))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("RESOURCE_NOT_FOUND"));

        // User A can delete their own repository
        mockMvc.perform(delete("/api/v1/repositories/" + repoId)
                        .header("Authorization", "Bearer " + tokenA))
                .andExpect(status().isNoContent());
    }
}

