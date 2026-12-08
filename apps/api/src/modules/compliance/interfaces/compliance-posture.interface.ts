export interface FrameworkPosture {
  frameworkId: string;
  frameworkName: string;
  frameworkCode: string;
  totalRequirements: number;
  compliantRequirements: number;
  partialRequirements: number;
  nonCompliantRequirements: number;
  compliancePercentage: number;
  lastAssessedAt: string | null;
}

export interface CompliancePostureResponse {
  frameworks: FrameworkPosture[];
  overallCompliancePercentage: number;
  generatedAt: string;
}

export interface RequirementCompliance {
  requirementId: string;
  requirementCode: string;
  requirementTitle: string;
  domain: string;
  mappedControls: MappedControlHealth[];
  evidenceCount: number;
  complianceStatus: 'COMPLIANT' | 'PARTIAL' | 'NON_COMPLIANT' | 'NOT_ASSESSED';
}

export interface MappedControlHealth {
  controlId: string;
  controlCode: string;
  controlTitle: string;
  controlStatus: string;
  lastTestResult: string | null;
  lastTestedAt: string | null;
  mappingStrength: string;
}

export interface FrameworkDetailResponse {
  frameworkId: string;
  frameworkName: string;
  frameworkCode: string;
  domains: DomainGroup[];
  gapAnalysis: {
    unmappedRequirements: number;
    failingControls: number;
    recommendations: GapRecommendation[];
  };
  summary: {
    totalRequirements: number;
    compliant: number;
    partial: number;
    nonCompliant: number;
    compliancePercentage: number;
  };
}

export interface DomainGroup {
  domain: string;
  requirements: RequirementCompliance[];
  compliant: number;
  total: number;
}

export interface GapRecommendation {
  requirementId: string;
  requirementCode: string;
  requirementTitle: string;
  gapType: 'NO_CONTROL' | 'FAILING_CONTROL' | 'NO_EVIDENCE' | 'STALE_EVIDENCE';
  priorityScore: number;
  description: string;
}

export interface GapAnalysisItem {
  requirementId: string;
  requirementCode: string;
  requirementTitle: string;
  domain: string;
  frameworkId: string;
  frameworkCode: string;
  gapType: 'NO_CONTROL' | 'FAILING_CONTROL' | 'NO_EVIDENCE' | 'STALE_EVIDENCE';
  priorityScore: number;
  details: string;
  mappedControls?: MappedControlHealth[];
}

export interface GapAnalysisResponse {
  gaps: GapAnalysisItem[];
  summary: {
    totalGaps: number;
    noControlGaps: number;
    failingControlGaps: number;
    noEvidenceGaps: number;
    staleEvidenceGaps: number;
    criticalGaps: number;
  };
  generatedAt: string;
}

export interface AssessmentComparison {
  assessment1: AssessmentSummary;
  assessment2: AssessmentSummary;
  delta: {
    scoreDelta: number;
    newGaps: string[];
    closedGaps: string[];
    improvements: string[];
    regressions: string[];
  };
}

export interface AssessmentSummary {
  id: string;
  title: string;
  frameworkId: string;
  score: number | null;
  assessedAt: string | null;
  status: string;
}

export interface ComplianceTrendPoint {
  month: string;
  compliancePercentage: number;
  assessmentId: string | null;
}

export interface ComplianceTrendResponse {
  frameworkId: string;
  frameworkCode: string;
  frameworkName: string;
  trend: ComplianceTrendPoint[];
  generatedAt: string;
}
