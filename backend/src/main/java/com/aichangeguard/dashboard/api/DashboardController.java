package com.aichangeguard.dashboard.api;

import com.aichangeguard.dashboard.model.DashboardActivityItem;
import com.aichangeguard.dashboard.model.DashboardStatsResponse;
import com.aichangeguard.dashboard.service.DashboardService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * Controller providing aggregated dashboard metrics, operational statistics, and recent activity feeds.
 */
@RestController
@RequestMapping("/api/v1/dashboard")
public class DashboardController {

    private final DashboardService dashboardService;

    public DashboardController(DashboardService dashboardService) {
        this.dashboardService = dashboardService;
    }

    /**
     * Retrieves high-level dashboard metrics, repository counts, PR counts, and risk distribution.
     */
    @GetMapping(value = "/stats", produces = "application/json")
    public ResponseEntity<DashboardStatsResponse> getStats() {
        return ResponseEntity.ok(dashboardService.calculateStats());
    }

    /**
     * Retrieves a chronological feed of recent repository and risk analysis activities.
     */
    @GetMapping(value = "/activity", produces = "application/json")
    public ResponseEntity<List<DashboardActivityItem>> getActivity(
            @RequestParam(defaultValue = "20") int limit
    ) {
        return ResponseEntity.ok(dashboardService.getRecentActivity(limit));
    }
}

