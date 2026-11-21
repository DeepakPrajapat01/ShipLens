package com.aichangeguard.orchestration.service;

import com.aichangeguard.orchestration.model.AnalysisRequest;
import com.aichangeguard.orchestration.model.AnalysisRun;
import com.aichangeguard.orchestration.model.AnalysisRunStatus;
import com.aichangeguard.orchestration.model.UnifiedAnalysisReport;
import com.aichangeguard.orchestration.repository.AnalysisRunRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest
@ActiveProfiles("test")
class AnalysisOrchestrationEngineTest {

    @Autowired
    private AnalysisOrchestrationEngine orchestrationEngine;

    @Autowired
    private AnalysisRunRepository runRepository;

    @TempDir
    Path tempDir;

    private Path gitRepo;
    private String baseSha;
    private String targetSha;

    @BeforeEach
    void setUp() throws Exception {
        gitRepo = tempDir.resolve("sample-repo");
        Files.createDirectories(gitRepo);

        runGit(gitRepo, "init");
        runGit(gitRepo, "config", "user.name", "ChangeGuard Tester");
        runGit(gitRepo, "config", "user.email", "tester@changeguard.local");
        runGit(gitRepo, "config", "commit.gpgsign", "false");

        // Base revision
        Files.writeString(gitRepo.resolve("pom.xml"),
                "<project xmlns=\"http://maven.apache.org/POM/4.0.0\">\n" +
                "  <modelVersion>4.0.0</modelVersion>\n" +
                "  <groupId>com.sample</groupId>\n" +
                "  <artifactId>sample-service</artifactId>\n" +
                "  <version>1.0.0</version>\n" +
                "</project>");

        Path src = Files.createDirectories(gitRepo.resolve("src/main/java/com/sample"));
        Files.writeString(src.resolve("OrderService.java"),
                "package com.sample;\n\n" +
                "public class OrderService {\n" +
                "    public String processOrder(String orderId) {\n" +
                "        return \"PROCESSED-\" + orderId;\n" +
                "    }\n" +
                "}\n");

        Path testDir = Files.createDirectories(gitRepo.resolve("src/test/java/com/sample"));
        Files.writeString(testDir.resolve("OrderServiceTest.java"),
                "package com.sample;\n\n" +
                "import org.junit.jupiter.api.Test;\n" +
                "import static org.junit.jupiter.api.Assertions.assertNotNull;\n\n" +
                "public class OrderServiceTest {\n" +
                "    @Test\n" +
                "    public void testProcess() {\n" +
                "        OrderService svc = new OrderService();\n" +
                "        assertNotNull(svc.processOrder(\"123\"));\n" +
                "    }\n" +
                "}\n");

        runGit(gitRepo, "add", ".");
        runGit(gitRepo, "commit", "-m", "Initial commit");
        baseSha = getHeadSha(gitRepo);

        // Target revision: modify OrderService and add REST controller
        Files.writeString(src.resolve("OrderService.java"),
                "package com.sample;\n\n" +
                "public class OrderService {\n" +
                "    public String processOrder(String orderId) {\n" +
                "        return \"PROCESSED-V2-\" + orderId;\n" +
                "    }\n" +
                "    public void cancelOrder(String orderId) {}\n" +
                "}\n");

        Files.writeString(src.resolve("OrderController.java"),
                "package com.sample;\n\n" +
                "import org.springframework.web.bind.annotation.GetMapping;\n" +
                "import org.springframework.web.bind.annotation.PathVariable;\n" +
                "import org.springframework.web.bind.annotation.RestController;\n\n" +
                "@RestController\n" +
                "public class OrderController {\n" +
                "    private final OrderService service = new OrderService();\n\n" +
                "    @GetMapping(\"/api/orders/{id}\")\n" +
                "    public String getOrder(@PathVariable String id) {\n" +
                "        return service.processOrder(id);\n" +
                "    }\n" +
                "}\n");

        runGit(gitRepo, "add", ".");
        runGit(gitRepo, "commit", "-m", "Add OrderController and update OrderService");
        targetSha = getHeadSha(gitRepo);
    }

    @Test
    @DisplayName("Complete end-to-end analysis pipeline executes and generates unified report")
    void testEndToEndPipelineSuccess() {
        AnalysisRequest request = new AnalysisRequest(
                gitRepo.toString(),
                baseSha,
                targetSha,
                false
        );

        String runId = "test-run-1";
        AnalysisRun result = orchestrationEngine.executePipeline(runId, request);

        assertThat(result.status()).isEqualTo(AnalysisRunStatus.COMPLETED);
        assertThat(result.progressPercent()).isEqualTo(100);
        assertThat(result.inspectionReport()).isNotNull();
        assertThat(result.diffResult()).isNotNull();
        assertThat(result.sourceReport()).isNotNull();
        assertThat(result.graphReport()).isNotNull();
        assertThat(result.apiReport()).isNotNull();
        assertThat(result.dbReport()).isNotNull();
        assertThat(result.testSelectionReport()).isNotNull();
        assertThat(result.riskReport()).isNotNull();

        UnifiedAnalysisReport unified = UnifiedAnalysisReport.from(result);
        assertThat(unified.runId()).isEqualTo(runId);
        assertThat(unified.riskLevel()).isNotNull();
        assertThat(unified.overallScore()).isGreaterThanOrEqualTo(0);
        assertThat(unified.findings()).isNotEmpty();
        assertThat(unified.recommendations()).isNotEmpty();
    }

    @Test
    @DisplayName("Pipeline marks run as FAILED when repository path does not exist")
    void testPipelineFailsOnInvalidRepositoryPath() {
        AnalysisRequest request = new AnalysisRequest(
                tempDir.resolve("non-existent-directory").toString(),
                baseSha,
                targetSha,
                false
        );

        String runId = "test-fail-run";
        AnalysisRun result = orchestrationEngine.executePipeline(runId, request);

        assertThat(result.status()).isEqualTo(AnalysisRunStatus.FAILED);
        assertThat(result.errorMessage()).contains("Repository path validation failed");
    }

    @Test
    @DisplayName("Pipeline marks run as FAILED when Git revisions are invalid")
    void testPipelineFailsOnInvalidGitRevisions() {
        AnalysisRequest request = new AnalysisRequest(
                gitRepo.toString(),
                "invalid-sha-0000000000000000000000000000000000000000",
                "invalid-sha-1111111111111111111111111111111111111111",
                false
        );

        String runId = "test-fail-git";
        AnalysisRun result = orchestrationEngine.executePipeline(runId, request);

        assertThat(result.status()).isEqualTo(AnalysisRunStatus.FAILED);
        assertThat(result.errorMessage()).contains("Git diff analysis failed");
    }

    @Test
    @DisplayName("Idempotent submission returns existing active run for identical repository and revisions")
    void testSubmitAnalysisIdempotency() throws Exception {
        AnalysisRequest request = new AnalysisRequest(
                gitRepo.toString(),
                baseSha,
                targetSha,
                false
        );

        AnalysisRun run1 = orchestrationEngine.submitAnalysis(request);
        assertThat(run1).isNotNull();

        // While run1 is pending or running, another submission with identical parameters should return the same run
        AnalysisRun run2 = orchestrationEngine.submitAnalysis(request);
        assertThat(run2.runId()).isEqualTo(run1.runId());

        // Wait for background async pipeline execution to complete so Windows file locks are released before tempDir teardown
        for (int i = 0; i < 50; i++) {
            var current = runRepository.findById(run1.runId());
            if (current.isPresent() && (current.get().status() == AnalysisRunStatus.COMPLETED || current.get().status() == AnalysisRunStatus.FAILED)) {
                break;
            }
            Thread.sleep(100);
        }
    }

    private void runGit(Path workingDir, String... args) throws Exception {
        List<String> cmd = new ArrayList<>();
        cmd.add("git");
        cmd.addAll(List.of(args));

        ProcessBuilder pb = new ProcessBuilder(cmd);
        pb.directory(workingDir.toFile());
        pb.environment().put("GIT_TERMINAL_PROMPT", "0");
        pb.environment().put("LC_ALL", "C");

        Process p = pb.start();
        boolean finished = p.waitFor(15, java.util.concurrent.TimeUnit.SECONDS);
        if (!finished) {
            p.destroyForcibly();
            throw new RuntimeException("Git command timed out: " + cmd);
        }
        if (p.exitValue() != 0) {
            String err = new String(p.getErrorStream().readAllBytes());
            throw new RuntimeException("Git command failed (" + p.exitValue() + "): " + cmd + "\n" + err);
        }
    }

    private String getHeadSha(Path workingDir) throws Exception {
        ProcessBuilder pb = new ProcessBuilder("git", "rev-parse", "HEAD");
        pb.directory(workingDir.toFile());
        Process p = pb.start();
        String sha = new String(p.getInputStream().readAllBytes()).trim();
        p.waitFor();
        return sha;
    }
}
