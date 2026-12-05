package com.aichangeguard.repository.api;

import com.aichangeguard.repository.model.RegisterRepositoryRequest;
import com.aichangeguard.repository.model.RepositorySettingsDto;
import com.aichangeguard.repository.store.ManagedRepositoryStore;
import com.aichangeguard.security.model.UserRole;
import com.aichangeguard.security.service.JwtTokenService;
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
import java.util.List;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class RepositoryManagementControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private ManagedRepositoryStore repositoryStore;

    @Autowired
    private JwtTokenService jwtTokenService;

    private String authHeader;

    @TempDir
    Path tempDir;

    @BeforeEach
    void setUp() {
        repositoryStore.clear();
        authHeader = "Bearer " + jwtTokenService.createAccessToken("usr-mgmt-test", "mgmt@example.com", UserRole.ROLE_USER);
    }

    @Test
    @DisplayName("Repository CRUD and settings lifecycle")
    void repositoryLifecycle() throws Exception {
        Path repoPath = Files.createDirectories(tempDir.resolve("my-service"));
        Files.writeString(repoPath.resolve("pom.xml"), "<project><modelVersion>4.0.0</modelVersion><artifactId>my-service</artifactId></project>");

        // 1. POST /api/v1/repositories (register)
        RegisterRepositoryRequest regRequest = new RegisterRepositoryRequest(
                "My Service",
                repoPath.toString(),
                "main",
                "Primary user microservice"
        );

        String responseBody = mockMvc.perform(post("/api/v1/repositories")
                        .header("Authorization", authHeader)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(regRequest)))
                .andExpect(status().isCreated())
                .andExpect(header().exists("Location"))
                .andExpect(jsonPath("$.id").exists())
                .andExpect(jsonPath("$.name").value("My Service"))
                .andExpect(jsonPath("$.status").value("CONNECTED"))
                .andReturn().getResponse().getContentAsString();

        String repoId = objectMapper.readTree(responseBody).get("id").asText();

        // 2. GET /api/v1/repositories (list)
        mockMvc.perform(get("/api/v1/repositories").header("Authorization", authHeader).accept(MediaType.APPLICATION_JSON))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].id").value(repoId));

        // 3. GET /api/v1/repositories/{id} (get details)
        mockMvc.perform(get("/api/v1/repositories/" + repoId).header("Authorization", authHeader).accept(MediaType.APPLICATION_JSON))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(repoId))
                .andExpect(jsonPath("$.name").value("My Service"));

        // 4. GET /api/v1/repositories/{id}/branches
        mockMvc.perform(get("/api/v1/repositories/" + repoId + "/branches").header("Authorization", authHeader).accept(MediaType.APPLICATION_JSON))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0]").value("main"));

        // 5. GET /api/v1/repositories/{id}/settings
        mockMvc.perform(get("/api/v1/repositories/" + repoId + "/settings").header("Authorization", authHeader).accept(MediaType.APPLICATION_JSON))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.defaultBranch").value("main"))
                .andExpect(jsonPath("$.autoAnalyzePrs").value(true));

        // 6. PUT /api/v1/repositories/{id}/settings
        RepositorySettingsDto updatedSettings = new RepositorySettingsDto(
                repoId, "main", false, 35, 75, 20, 60000, 300, List.of("src/test/**")
        );

        mockMvc.perform(put("/api/v1/repositories/" + repoId + "/settings")
                        .header("Authorization", authHeader)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(updatedSettings)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.autoAnalyzePrs").value(false))
                .andExpect(jsonPath("$.riskLowThreshold").value(35))
                .andExpect(jsonPath("$.riskModerateThreshold").value(75));

        // 7. DELETE /api/v1/repositories/{id}
        mockMvc.perform(delete("/api/v1/repositories/" + repoId).header("Authorization", authHeader))
                .andExpect(status().isNoContent());

        // 8. Confirm deletion
        mockMvc.perform(get("/api/v1/repositories/" + repoId).header("Authorization", authHeader))
                .andExpect(status().isNotFound());
    }
}

