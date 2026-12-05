package com.aichangeguard.orchestration.api;

import com.aichangeguard.orchestration.model.AnalysisRequest;
import com.aichangeguard.orchestration.model.AnalysisRun;
import com.aichangeguard.orchestration.repository.AnalysisRunRepository;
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

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class AnalysisControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private AnalysisRunRepository runRepository;

    @Autowired
    private JwtTokenService jwtTokenService;

    private static final String OWNER_ID = "usr-analysis-test";
    private String authHeader;

    @TempDir
    Path tempDir;

    @BeforeEach
    void setUp() {
        runRepository.clear();
        authHeader = "Bearer " + jwtTokenService.createAccessToken(OWNER_ID, "analysis@example.com", UserRole.ROLE_USER);
    }

    @Test
    @DisplayName("POST /api/v1/analysis accepts valid request and returns 202 with Location")
    void submitAnalysisSuccess() throws Exception {
        Path repo = Files.createDirectories(tempDir.resolve("valid-repo"));
        AnalysisRequest request = new AnalysisRequest(
                repo.toString(),
                "base-sha-12345",
                "target-sha-67890",
                false
        );

        mockMvc.perform(post("/api/v1/analysis")
                        .header("Authorization", authHeader)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isAccepted())
                .andExpect(header().exists("Location"))
                .andExpect(jsonPath("$.runId").isNotEmpty())
                .andExpect(jsonPath("$.status").isNotEmpty())
                .andExpect(jsonPath("$.repositoryPath").value(repo.toString()));
    }

    @Test
    @DisplayName("POST /api/v1/analysis rejects invalid request with 400 Bad Request")
    void submitAnalysisValidationFailure() throws Exception {
        // Missing repository path and revisions
        AnalysisRequest invalidRequest = new AnalysisRequest(
                "",
                "",
                "",
                false
        );

        mockMvc.perform(post("/api/v1/analysis")
                        .header("Authorization", authHeader)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(invalidRequest)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_ERROR"));
    }

    @Test
    @DisplayName("GET /api/v1/analysis/{runId} returns 200 for existing run")
    void getRunSuccess() throws Exception {
        String runId = "test-query-run";
        AnalysisRequest req = new AnalysisRequest("/test/path", "base", "target", false);
        AnalysisRun run = AnalysisRun.pending(runId, req, OWNER_ID);
        runRepository.save(run);

        mockMvc.perform(get("/api/v1/analysis/" + runId).header("Authorization", authHeader))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.runId").value(runId))
                .andExpect(jsonPath("$.status").value("PENDING"));
    }

    @Test
    @DisplayName("GET /api/v1/analysis/{runId} returns 404 for unknown run")
    void getRunNotFound() throws Exception {
        mockMvc.perform(get("/api/v1/analysis/non-existent-run-id").header("Authorization", authHeader))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("RESOURCE_NOT_FOUND"));
    }

    @Test
    @DisplayName("GET /api/v1/analysis/{runId}/report returns 200 with UnifiedAnalysisReport")
    void getReportSuccess() throws Exception {
        String runId = "test-report-run";
        AnalysisRequest req = new AnalysisRequest("/test/repo", "b1", "t1", false);
        AnalysisRun run = AnalysisRun.pending(runId, req, OWNER_ID);
        runRepository.save(run);

        mockMvc.perform(get("/api/v1/analysis/" + runId + "/report").header("Authorization", authHeader))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.runId").value(runId))
                .andExpect(jsonPath("$.riskLevel").value("INDETERMINATE"));
    }

    @Test
    @DisplayName("GET /api/v1/analysis lists runs and supports repositoryPath filter")
    void listRunsSuccess() throws Exception {
        String repoA = "/test/repoA";
        String repoB = "/test/repoB";

        runRepository.save(AnalysisRun.pending("run-a", new AnalysisRequest(repoA, "b", "t", false), OWNER_ID));
        runRepository.save(AnalysisRun.pending("run-b", new AnalysisRequest(repoB, "b", "t", false), OWNER_ID));

        // Unfiltered
        mockMvc.perform(get("/api/v1/analysis").header("Authorization", authHeader))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$").isArray());

        // Filtered by repositoryPath
        mockMvc.perform(get("/api/v1/analysis").header("Authorization", authHeader).param("repositoryPath", repoA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$").isArray())
                .andExpect(jsonPath("$[0].repositoryPath").value(repoA));
    }

    @Test
    @DisplayName("POST /api/v1/analysis/{runId}/cancel transitions run status to CANCELLED")
    void cancelRunSuccess() throws Exception {
        String runId = "run-to-cancel";
        runRepository.save(AnalysisRun.pending(runId, new AnalysisRequest("/test/repo", "b", "t", false), OWNER_ID));

        mockMvc.perform(post("/api/v1/analysis/" + runId + "/cancel").header("Authorization", authHeader))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.runId").value(runId))
                .andExpect(jsonPath("$.status").value("CANCELLED"));
    }

    @Test
    @DisplayName("GET /api/v1/analysis/{runId}/stages returns stage-by-stage progression")
    void getStagesSuccess() throws Exception {
        String runId = "run-stages-test";
        runRepository.save(AnalysisRun.pending(runId, new AnalysisRequest("/test/repo", "b", "t", false), OWNER_ID));

        mockMvc.perform(get("/api/v1/analysis/" + runId + "/stages").header("Authorization", authHeader))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$").isArray())
                .andExpect(jsonPath("$[0].stage").value("INITIALIZING"))
                .andExpect(jsonPath("$[0].description").exists());
    }

    @Test
    @DisplayName("GET /api/v1/analysis/{runId}/findings returns filtered findings")
    void getFindingsSuccess() throws Exception {
        String runId = "run-findings-test";
        runRepository.save(AnalysisRun.pending(runId, new AnalysisRequest("/test/repo", "b", "t", false), OWNER_ID));

        mockMvc.perform(get("/api/v1/analysis/" + runId + "/findings").header("Authorization", authHeader))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.runId").value(runId))
                .andExpect(jsonPath("$.totalFindings").value(0))
                .andExpect(jsonPath("$.severityCounts").isMap())
                .andExpect(jsonPath("$.categoryCounts").isMap());
    }

    @Test
    @DisplayName("GET /api/v1/analysis/{runId}/graph returns dependency graph DTO")
    void getGraphSuccess() throws Exception {
        String runId = "run-graph-test";
        runRepository.save(AnalysisRun.pending(runId, new AnalysisRequest("/test/repo", "b", "t", false), OWNER_ID));

        mockMvc.perform(get("/api/v1/analysis/" + runId + "/graph").header("Authorization", authHeader))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.runId").value(runId))
                .andExpect(jsonPath("$.nodes").isArray())
                .andExpect(jsonPath("$.edges").isArray());
    }

    @Test
    @DisplayName("GET /api/v1/analysis/{runId}/tests returns test intelligence DTO")
    void getTestsSuccess() throws Exception {
        String runId = "run-tests-test";
        runRepository.save(AnalysisRun.pending(runId, new AnalysisRequest("/test/repo", "b", "t", false), OWNER_ID));

        mockMvc.perform(get("/api/v1/analysis/" + runId + "/tests").header("Authorization", authHeader))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.runId").value(runId))
                .andExpect(jsonPath("$.summary").exists())
                .andExpect(jsonPath("$.selectedTests").isArray());
    }
}
