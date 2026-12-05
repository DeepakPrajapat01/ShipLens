/**
 * AI ChangeGuard TypeScript Data Models
 * Matches backend contracts specified in docs/API_CONVENTIONS.md and docs/05-OPERATIONS/FRONTEND_API_REFERENCE.md
 */

export type RiskLevel = "LOW" | "MODERATE" | "HIGH" | "INDETERMINATE";

export type RiskCategory =
  | "API_COMPATIBILITY"
  | "DATABASE_IMPACT"
  | "DEPENDENCY_IMPACT"
  | "TEST_FAILURE"
  | "SECURITY"
  | "CODE_CHANGE_COMPLEXITY"
  | "ANALYSIS_UNCERTAINTY";

export type RiskSeverity = "CRITICAL" | "HIGH" | "MEDIUM" | "LOW" | "INFO";

export type EvidenceConfidence = "HIGH" | "MEDIUM" | "LOW" | "UNKNOWN";

export type RecommendationPriority = "BLOCKING" | "HIGH" | "MEDIUM" | "LOW";

export interface UserProfileResponse {
  id: string;
  email: string;
  displayName: string;
  role: string;
  createdAt: string;
}

export interface AuthResponse {
  accessToken: string;
  refreshToken: string;
  tokenType: string;
  expiresInSeconds: number;
  user: UserProfileResponse;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface RegisterRequest {
  email: string;
  password: string;
  displayName: string;
}

export interface RefreshTokenRequest {
  refreshToken: string;
}

export interface DashboardStatsResponse {
  totalRepositories: number;
  activePullRequests: number;
  totalAnalysisRuns: number;
  highRiskRuns: number;
  moderateRiskRuns: number;
  lowRiskRuns: number;
  indeterminateRiskRuns: number;
  averageDurationMs: number;
  passRatePercent: number;
  generatedAt: string;
}

export interface DashboardActivityItem {
  id: string;
  type: string;
  title: string;
  description?: string | null;
  repositoryId?: string | null;
  repositoryName?: string | null;
  runId?: string | null;
  prNumber?: number | null;
  riskLevel?: RiskLevel | null;
  timestamp: string;
}

export interface ApiErrorResponse {
  code: string;
  message: string;
  correlationId?: string;
  timestamp?: string;
}

/* ========================================================================= */
/* Repository Management Types                                               */
/* ========================================================================= */

export interface RepositorySettingsDto {
  repositoryId: string;
  defaultBranch: string;
  autoAnalyzePrs: boolean;
  riskLowThreshold: number;
  riskModerateThreshold: number;
  maxDirectoryDepth: number;
  maxFileInspectionCount: number;
  testTimeoutSeconds: number;
  excludedPaths: string[];
}

export interface ManagedRepository {
  id: string;
  name: string;
  repositoryPath: string;
  defaultBranch: string | null;
  description: string | null;
  status: string;
  createdAt: string;
  updatedAt: string;
  settings: RepositorySettingsDto | null;
  lastAnalyzedAt: string | null;
  lastRiskLevel: string | null;
  lastRiskScore: number | null;
  ownerId: string | null;
}

export interface RegisterRepositoryRequest {
  name: string;
  repositoryPath: string;
  defaultBranch?: string;
  description?: string;
}

/* ========================================================================= */
/* Pull Request & Analysis Types                                             */
/* ========================================================================= */

export type AnalysisRunStatus = "PENDING" | "RUNNING" | "COMPLETED" | "FAILED" | "CANCELLED";

export type AnalysisStage =
  | "INITIALIZING"
  | "INSPECTING_REPOSITORY"
  | "ANALYZING_DIFF"
  | "PARSING_SOURCES"
  | "BUILDING_DEPENDENCY_GRAPH"
  | "ANALYZING_API_IMPACT"
  | "ANALYZING_DATABASE_IMPACT"
  | "SELECTING_TESTS"
  | "EXECUTING_TESTS"
  | "ASSESSING_RISK"
  | "COMPLETED"
  | "FAILED";

export interface AnalysisRunSummary {
  runId: string;
  repositoryPath: string;
  baseRevision: string;
  targetRevision: string;
  status: AnalysisRunStatus;
  stage: AnalysisStage;
  progressPercent: number;
  riskLevel: RiskLevel | null;
  overallScore: number;
  createdAt: string;
  completedAt: string | null;
  errorMessage: string | null;
}

export type StageExecutionStatus =
  | "COMPLETED"
  | "RUNNING"
  | "PENDING"
  | "FAILED"
  | "CANCELLED"
  | "SKIPPED";

export interface AnalysisStageDetailDto {
  stage: AnalysisStage;
  name: string;
  status: StageExecutionStatus;
  progressPercent: number;
  description: string;
  startedAt: string | null;
  completedAt: string | null;
  durationMs: number | null;
}

export interface AnalysisRun {
  runId: string;
  repositoryPath: string;
  baseRevision: string;
  targetRevision: string;
  status: AnalysisRunStatus;
  stage: AnalysisStage;
  progressPercent: number;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
  errorMessage: string | null;
  warnings?: string[];
  riskReport?: {
    overallScore: number;
    riskLevel: RiskLevel;
    findings?: Array<{
      fingerprint: string;
      category: string;
      severity: string;
      confidence: string;
      title: string;
      description: string;
      sourceFile?: string;
      sourceLine?: number;
      isDeterministic: boolean;
      score: number;
    }>;
  } | null;
}

export interface SubmitAnalysisRequest {
  repositoryPath: string;
  baseRevision: string;
  targetRevision: string;
}

export interface PullRequestSummaryDto {
  id: string;
  repositoryId: string;
  repositoryFullName: string;
  prNumber: number;
  title: string;
  baseRef: string;
  baseSha: string;
  headRef: string;
  headSha: string;
  authorLogin: string | null;
  state: string;
  latestRunId: string | null;
  latestRiskLevel: RiskLevel | null;
  latestRiskScore: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface PullRequestDetailDto {
  pullRequest: PullRequestSummaryDto;
  associatedRuns: AnalysisRunSummary[];
}

/* ========================================================================= */
/* GitHub Integration & Onboarding Types                                     */
/* ========================================================================= */

export type GitHubAccountType = "User" | "Organization";
export type GitHubRepositorySelection = "all" | "selected";

export interface GitHubInstallationStatus {
  connected: boolean;
  installationId?: number | null;
  accountLogin?: string | null;
  accountType?: GitHubAccountType | string | null;
  repositorySelection?: GitHubRepositorySelection | string | null;
  repositoryCount?: number | null;
  permittedRepositories?: string[] | null;
  createdAt?: string | null;
  updatedAt?: string | null;
  installedBy?: string | null;
}

export interface GitHubInstallUrlResponse {
  installUrl: string;
  appId?: string | number | null;
  appName?: string | null;
  state?: string | null;
}

export interface GitHubInstallationVerifyRequest {
  installationId: number;
  setupAction?: string | null;
  state: string;
}

export interface GitHubRepositoryInfo {
  id: number;
  name: string;
  fullName: string;
  defaultBranch: string;
  privateRepo: boolean;
  description?: string | null;
  htmlUrl?: string | null;
}

export interface GitHubInstallationVerifyResponse {
  verified: boolean;
  status: "ACTIVE" | "PENDING_WEBHOOK" | "NOT_FOUND" | "SUSPENDED" | string;
  installation?: GitHubInstallationStatus | null;
  message?: string | null;
}

/* ========================================================================= */
/* Risk Assessment & Evidence Report Types                                   */
/* ========================================================================= */

export interface NormalizedRiskFinding {
  fingerprint: string;
  category: RiskCategory;
  severity: RiskSeverity;
  confidence: EvidenceConfidence;
  title: string;
  description: string;
  sourceFile?: string | null;
  sourceLine?: number | null;
  baseValue?: string | null;
  targetValue?: string | null;
  evidenceReference?: string | null;
  isDeterministic: boolean;
  scoreContribution: number;
  duplicateCount: number;
}

export interface Recommendation {
  priority: RecommendationPriority;
  action: string;
  rationale: string;
  affectedTargets?: string[] | null;
}

export interface UnifiedAnalysisReport {
  runId: string;
  repositoryPath: string;
  baseRevision: string;
  targetRevision: string;
  status: AnalysisRunStatus;
  riskLevel: RiskLevel;
  overallScore: number;
  filesChanged: number;
  linesAdded: number;
  linesDeleted: number;
  selectedTestsCount: number;
  testExecutionAttempted: boolean;
  testExecutionPassed: boolean;
  findings: NormalizedRiskFinding[];
  recommendations: Recommendation[];
  limitations: string[];
  warnings: string[];
  completedAt?: string | null;
  disclaimer: string;
}

export interface AnalysisFindingsDto {
  runId: string;
  totalFindings: number;
  severityCounts: Record<string, number>;
  categoryCounts: Record<string, number>;
  findings: NormalizedRiskFinding[];
}

export interface SourcePosition {
  line: number;
  column: number;
}

export interface SourceRange {
  begin: SourcePosition;
  end: SourcePosition;
}

export interface GraphNodeDto {
  id: string;
  kind: string;
  qualifiedName: string;
  simpleName: string;
  parentTypeId?: string | null;
  sourceRange?: SourceRange | null;
  metadata?: Record<string, unknown> | null;
}

export interface GraphEdgeDto {
  sourceNodeId: string;
  targetNodeId: string;
  type: string;
  resolutionStatus: string;
  evidence?: string | null;
  callSite?: SourceRange | null;
}

export interface GraphReport {
  totalNodes: number;
  totalTypeNodes: number;
  totalMethodNodes: number;
  totalEdges: number;
  resolvedCallEdges: number;
  unresolvedInvocationsCount: number;
  cyclesDetected: number;
  generatedAt?: string | null;
  limitations?: string[] | null;
}

export interface UnresolvedInvocationDto {
  callerNodeId: string;
  targetMethodName: string;
  targetScope: string;
  reason: string;
  callSite?: SourceRange | null;
}

export interface DependencyGraphDto {
  runId: string;
  nodes: GraphNodeDto[];
  edges: GraphEdgeDto[];
  summary: GraphReport;
  unresolvedInvocations: UnresolvedInvocationDto[];
}

export interface TestSelectionSummaryDto {
  totalDiscovered: number;
  totalSelected: number;
  totalExecuted: number;
  passedCount: number;
  failedCount: number;
  skippedCount: number;
  fallbackTriggered: boolean;
  fallbackReason?: string | null;
}

export interface SelectedTestDto {
  testClass: string;
  testMethod: string;
  displayName: string;
  selectionReason: string;
  confidence: string;
  rationale?: string | null;
}

export interface TestExecutionDetailDto {
  testClass: string;
  testMethod: string;
  status: string;
  durationMs: number;
  failureMessage?: string | null;
  failureStackTrace?: string | null;
}

export interface TestIntelligenceDto {
  runId: string;
  summary: TestSelectionSummaryDto;
  selectedTests: SelectedTestDto[];
  executions: TestExecutionDetailDto[];
  executionLogs?: string | null;
}


