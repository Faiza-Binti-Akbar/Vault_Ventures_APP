export type ReadinessStatus = 'unassessed' | 'incomplete' | 'current' | 'stale';
export type ReadinessSummary = {
  status: ReadinessStatus;
  assessmentId?: string;
  overallScore?: number | null;
  createdAt?: string;
  recommendation?: string | null;
  staleReasons?: ('inputs' | 'funding' | 'rubric')[];
};
export type ReadinessRubric = {
  version: string;
  factors: {
    code: string;
    label: string;
    questions: { id: string; prompt: string; options: { code: string; label: string }[] }[];
  }[];
};
export type ReadinessInputs = { revision: number; answers: Record<string, string>; resumeFactor: string | null };
export type ReadinessAssessment = {
  inputRevision: number;
  id: string;
  createdAt: string;
  rubricVersion: string;
  overallScore: number | null;
  incomplete: boolean;
  recommendations: { factorCode: string; message: string }[];
};
export type ReadinessResult = ReadinessAssessment & {
  source: { rubricHash: string; inputSchemaVersion: number; inputCreatedAt: string; answersHash: string; fundingTargetBdt: string | null };
  factors: { code: string; label: string; score: number | null; weightBps: number; incomplete: boolean; weak: boolean; missing: string[];
    contribution: { numerator: number; denominator: number } | null;
    evidence: { questionId: string; prompt: string; answerCode: string | null; answerLabel: string | null; points: number | null }[] }[];
};
export type ReadinessCurrent = ReadinessSummary & { assessment: ReadinessResult | null };

export function readinessLabel(summary?: ReadinessSummary) {
  if (!summary) return 'Readiness unavailable';
  switch (summary.status) {
    case 'current': return `Readiness ${summary.overallScore}/100`;
    case 'stale': return summary.overallScore == null ? 'Reassessment needed' : `Previous score ${summary.overallScore}/100 · Reassess`;
    case 'incomplete': return 'Incomplete assessment';
    case 'unassessed': return 'No assessment yet';
  }
}
