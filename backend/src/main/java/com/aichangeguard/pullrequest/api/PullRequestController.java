package com.aichangeguard.pullrequest.api;

import com.aichangeguard.orchestration.model.AnalysisRun;
import com.aichangeguard.pullrequest.model.PullRequestDetailDto;
import com.aichangeguard.pullrequest.model.PullRequestSummaryDto;
import com.aichangeguard.pullrequest.service.PullRequestService;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.net.URI;
import java.util.List;

/**
 * Controller exposing REST endpoints for querying monitored pull requests and triggering analyses.
 */
@RestController
@RequestMapping("/api/v1/pull-requests")
public class PullRequestController {

    private final PullRequestService pullRequestService;

    public PullRequestController(PullRequestService pullRequestService) {
        this.pullRequestService = pullRequestService;
    }

    /**
     * Lists monitored pull requests with optional filtering by repository and status.
     */
    @GetMapping(produces = "application/json")
    public ResponseEntity<List<PullRequestSummaryDto>> listPullRequests(
            @RequestParam(required = false) String repositoryId,
            @RequestParam(required = false) String state
    ) {
        return ResponseEntity.ok(pullRequestService.listPullRequests(repositoryId, state));
    }

    /**
     * Retrieves details and associated analysis runs for a single pull request.
     */
    @GetMapping(value = "/{id}", produces = "application/json")
    public ResponseEntity<PullRequestDetailDto> getPullRequest(@PathVariable String id) {
        return ResponseEntity.ok(pullRequestService.getPullRequest(id));
    }

    /**
     * Manually triggers ChangeGuard analysis for a pull request.
     */
    @PostMapping(value = "/{id}/trigger-analysis", produces = "application/json")
    public ResponseEntity<AnalysisRun> triggerAnalysis(@PathVariable String id) {
        AnalysisRun run = pullRequestService.triggerAnalysis(id);
        URI location = URI.create("/api/v1/analysis/" + run.runId());
        return ResponseEntity.status(HttpStatus.ACCEPTED).location(location).body(run);
    }
}

