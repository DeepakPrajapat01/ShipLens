package com.aichangeguard.dashboard.api;

import com.aichangeguard.orchestration.model.AnalysisRequest;
import com.aichangeguard.orchestration.model.AnalysisRun;
import com.aichangeguard.orchestration.repository.AnalysisRunRepository;
import com.aichangeguard.pullrequest.model.PullRequestSummaryDto;
import com.aichangeguard.pullrequest.store.PullRequestStore;
import com.aichangeguard.repository.model.ManagedRepository;
import com.aichangeguard.repository.model.RepositorySettingsDto;
import com.aichangeguard.repository.store.ManagedRepositoryStore;
import com.aichangeguard.risk.model.RiskCategory;
import com.aichangeguard.risk.model.RiskLevel;
import com.aichangeguard.risk.model.RiskReport;
import com.aichangeguard.security.model.UserRole;
import com.aichangeguard.security.service.JwtTokenService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import java.time.Instant;
import java.util.Collections;
import java.util.Map;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class DashboardControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ManagedRepositoryStore repositoryStore;

    @Autowired
    private PullRequestStore pullRequestStore;

    @Autowired
    private AnalysisRunRepository runRepository;

    @Autowired
    private JwtTokenService jwtTokenService;

    private static final String OWNER_ID = "usr-dash-test";
    private String authHeader;

    @BeforeEach
    void setUp() {
        repositoryStore.clear();
        pullRequestStore.clear();
        runRepository.clear();
        authHeader = "Bearer " + jwtTokenService.createAccessToken(OWNER_ID, "dash@example.com", UserRole.ROLE_USER);
    }

    @Test
    @DisplayName("GET /api/v1/dashboard/stats returns aggregate metrics")
    void getStatsSuccess() throws Exception {
        // Seed 1 repository
        ManagedRepository repo = new ManagedRepository(
                "repo-dash-1", "service-a", "/path/a", "main", "desc", "CONNECTED",
                Instant.now(), Instant.now(), RepositorySettingsDto.defaults("repo-dash-1", "main"),
                null, null, null, OWNER_ID
        );
        repositoryStore.save(repo);

        // Seed 1 open PR
        PullRequestSummaryDto pr = new PullRequestSummaryDto(
                "pr-dash-1", "repo-dash-1", "org/service-a", 101, "Feature A",
                "main", "sha-base", "feature", "sha-head", "alice", "OPEN",
                null, null, null, Instant.now(), Instant.now()
        );
        pullRequestStore.save(pr);

        // Seed 1 completed run with risk report
        AnalysisRun run = AnalysisRun.pending("run-dash-1", new AnalysisRequest("/path/a", "sha-base", "sha-head"), OWNER_ID);
        RiskReport report = new RiskReport(
                "/path/a", "sha-base", "sha-head", RiskLevel.HIGH, 85,
                null, Map.of(RiskCategory.API_COMPATIBILITY, 40),
                Collections.emptyList(), Collections.emptyList(), Collections.emptyList(),
                Collections.emptyList(), Instant.now(), "1.0.0", RiskReport.SAFETY_DISCLAIMER
        );
        AnalysisRun completed = run.withCompletedReports(
                Collections.emptyList(), null, null, null, null, null, null, null, null, report
        );
        runRepository.save(completed);

        mockMvc.perform(get("/api/v1/dashboard/stats").header("Authorization", authHeader).accept(MediaType.APPLICATION_JSON))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalRepositories").value(1))
                .andExpect(jsonPath("$.activePullRequests").value(1))
                .andExpect(jsonPath("$.totalAnalysisRuns").value(1))
                .andExpect(jsonPath("$.highRiskRuns").value(1))
                .andExpect(jsonPath("$.generatedAt").exists());
    }

    @Test
    @DisplayName("GET /api/v1/dashboard/activity returns chronological activity feed")
    void getActivitySuccess() throws Exception {
        repositoryStore.save(new ManagedRepository(
                "repo-1", "repo-1", "/path/repo-1", "main", "desc", "CONNECTED",
                Instant.now(), Instant.now(), RepositorySettingsDto.defaults("repo-1", "main"),
                null, null, null, OWNER_ID
        ));
        PullRequestSummaryDto pr = new PullRequestSummaryDto(
                "pr-act-1", "repo-1", "org/repo-1", 42, "Fix bug",
                "main", "sha-1", "bugfix", "sha-2", "bob", "OPEN",
                null, null, null, Instant.now(), Instant.now()
        );
        pullRequestStore.save(pr);

        mockMvc.perform(get("/api/v1/dashboard/activity?limit=10").header("Authorization", authHeader).accept(MediaType.APPLICATION_JSON))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$").isArray())
                .andExpect(jsonPath("$[0].type").value("PR_OPENED"))
                .andExpect(jsonPath("$[0].prNumber").value(42));
    }
}

