package com.aichangeguard.pullrequest.api;

import com.aichangeguard.pullrequest.model.PullRequestSummaryDto;
import com.aichangeguard.pullrequest.store.PullRequestStore;
import com.aichangeguard.repository.model.ManagedRepository;
import com.aichangeguard.repository.model.RepositorySettingsDto;
import com.aichangeguard.repository.store.ManagedRepositoryStore;
import com.aichangeguard.security.model.UserRole;
import com.aichangeguard.security.service.JwtTokenService;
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

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class PullRequestControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private PullRequestStore pullRequestStore;

    @Autowired
    private ManagedRepositoryStore repositoryStore;

    @Autowired
    private JwtTokenService jwtTokenService;

    private static final String OWNER_ID = "usr-pr-test";
    private String authHeader;

    @TempDir
    Path tempDir;

    @BeforeEach
    void setUp() {
        pullRequestStore.clear();
        repositoryStore.clear();
        authHeader = "Bearer " + jwtTokenService.createAccessToken(OWNER_ID, "pr@example.com", UserRole.ROLE_USER);
    }

    @Test
    @DisplayName("GET /api/v1/pull-requests lists tracked pull requests with filtering")
    void listPullRequests() throws Exception {
        repositoryStore.save(new ManagedRepository(
                "repo-1", "repo-1", "/path/repo-1", "main", "desc", "CONNECTED",
                Instant.now(), Instant.now(), RepositorySettingsDto.defaults("repo-1", "main"),
                null, null, null, OWNER_ID
        ));
        repositoryStore.save(new ManagedRepository(
                "repo-2", "repo-2", "/path/repo-2", "main", "desc", "CONNECTED",
                Instant.now(), Instant.now(), RepositorySettingsDto.defaults("repo-2", "main"),
                null, null, null, OWNER_ID
        ));

        PullRequestSummaryDto pr1 = new PullRequestSummaryDto(
                "pr-test-1", "repo-1", "org/repo-1", 10, "Feature 1",
                "main", "sha-a", "feat-1", "sha-b", "alice", "OPEN",
                null, null, null, Instant.now(), Instant.now()
        );
        PullRequestSummaryDto pr2 = new PullRequestSummaryDto(
                "pr-test-2", "repo-2", "org/repo-2", 20, "Fix 2",
                "main", "sha-c", "fix-2", "sha-d", "bob", "CLOSED",
                null, null, null, Instant.now(), Instant.now()
        );
        pullRequestStore.save(pr1);
        pullRequestStore.save(pr2);

        // List all
        mockMvc.perform(get("/api/v1/pull-requests").header("Authorization", authHeader).accept(MediaType.APPLICATION_JSON))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2));

        // Filter by state=OPEN
        mockMvc.perform(get("/api/v1/pull-requests?state=OPEN").header("Authorization", authHeader).accept(MediaType.APPLICATION_JSON))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].prNumber").value(10));
    }

    @Test
    @DisplayName("GET /api/v1/pull-requests/{id} returns PR detail")
    void getPullRequestDetail() throws Exception {
        repositoryStore.save(new ManagedRepository(
                "repo-1", "repo-1", "/path/repo-1", "main", "desc", "CONNECTED",
                Instant.now(), Instant.now(), RepositorySettingsDto.defaults("repo-1", "main"),
                null, null, null, OWNER_ID
        ));
        PullRequestSummaryDto pr = new PullRequestSummaryDto(
                "pr-single", "repo-1", "org/repo-1", 99, "Critical Refactor",
                "main", "sha-x", "refactor", "sha-y", "carol", "OPEN",
                null, null, null, Instant.now(), Instant.now()
        );
        pullRequestStore.save(pr);

        mockMvc.perform(get("/api/v1/pull-requests/pr-single").header("Authorization", authHeader).accept(MediaType.APPLICATION_JSON))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.pullRequest.id").value("pr-single"))
                .andExpect(jsonPath("$.pullRequest.prNumber").value(99))
                .andExpect(jsonPath("$.associatedRuns").isArray());
    }

    @Test
    @DisplayName("POST /api/v1/pull-requests/{id}/trigger-analysis triggers run and returns 202")
    void triggerAnalysisSuccess() throws Exception {
        Path repoPath = Files.createDirectories(tempDir.resolve("local-repo"));
        ManagedRepository repo = new ManagedRepository(
                "repo-trigger", "local-service", repoPath.toString(), "main", "desc", "CONNECTED",
                Instant.now(), Instant.now(), RepositorySettingsDto.defaults("repo-trigger", "main"),
                null, null, null, OWNER_ID
        );
        repositoryStore.save(repo);

        PullRequestSummaryDto pr = new PullRequestSummaryDto(
                "pr-trigger-1", "repo-trigger", "org/local-service", 55, "Add Service",
                "main", "sha-1", "feature", "sha-2", "dev", "OPEN",
                null, null, null, Instant.now(), Instant.now()
        );
        pullRequestStore.save(pr);

        mockMvc.perform(post("/api/v1/pull-requests/pr-trigger-1/trigger-analysis").header("Authorization", authHeader).accept(MediaType.APPLICATION_JSON))
                .andExpect(status().isAccepted())
                .andExpect(header().exists("Location"))
                .andExpect(jsonPath("$.runId").exists())
                .andExpect(jsonPath("$.status").value("PENDING"));
    }
}

