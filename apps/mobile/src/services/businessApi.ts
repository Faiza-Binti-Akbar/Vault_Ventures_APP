import type { ReadinessSummary } from './readinessApi';

export const wizardSteps = ['basics', 'business_model', 'market_competition', 'team_capability', 'funding_requirement', 'traction_validation', 'review'] as const;
export type WizardStep = typeof wizardSteps[number];
export const wizardLabels: Record<WizardStep, string> = {
  basics: 'Business Basics', business_model: 'Business Model', market_competition: 'Market & Competition',
  team_capability: 'Team & Founder Capability', traction_validation: 'Traction & Customer Validation', review: 'Review',
  funding_requirement: 'Funding & Requirements',
};
export type Draft = {
  microProposedTerms:string|null;largeStandardProposedTerms:string|null;
  declaredTeamSize: string | null;
  industryDetail: string | null; stageDetail: string | null;
  problemStatement:string|null;proposedSolution:string|null;targetCustomer:string|null;revenueMethod:string|null;
  riskLevel: string | null;
  expectedInvolvement: string | null;
  requiredExperienceLevel: string | null;
  requiredAvailability: string | null;
  compensationPreference: string | null;
  businessName: string | null;
  description: string | null;
  industry: string | null;
  businessStage: string | null;
  location: string | null;
  businessModelSummary: string | null;
  marketCompetitionSummary: string | null;
  teamCapabilitySummary: string | null;
  tractionValidationSummary: string | null;
  fundingTargetBdt: string | null;
  fundingPurpose: string | null;
  professionalRequirementsNote: string | null;
};
export type RequiredSkill = { code: string; label: string; active: boolean };
export type Business = Draft & {
  id: string;
  status: 'draft' | 'pending_review' | 'rejected' | 'approved' | 'published' | 'unpublished';
  contentRevision: number;
  lifecycleRevision: number;
  industryLabel: string | null;
  stageLabel: string | null;
  revision: number;
  createdAt: string;
  updatedAt: string;
  wizardResumeStep: WizardStep | null;
  populatedGroups: (WizardStep | 'professional_requirements')[];
  requiredSkills: RequiredSkill[];
  unlistedRequiredSkills: string[];
  acceptedInvestmentTypes: string[];
  requiredSkillCount: number;
  logoFileId?: string | null;
  readiness?: ReadinessSummary;
};
export type BusinessListItem = Pick<Business, 'id'|'status'|'businessName'|'description'|'industry'|'businessStage'
  |'industryLabel'|'stageLabel'|'location'|'revision'|'contentRevision'|'lifecycleRevision'|'createdAt'|'updatedAt'
  |'requiredSkillCount'|'populatedGroups'|'wizardResumeStep'|'fundingTargetBdt'|'readiness'|'logoFileId'>;
export type BusinessSummary = { totalBusinesses: number; draftBusinesses: number; pendingBusinesses:number; publishedBusinesses:number; preview: BusinessListItem[] };
type AuthFetch = (path: string, init?: RequestInit) => Promise<Response>;

export function createBusinessOperationKey() {
  // Used only for deduplication within the authenticated owner's drafts.
  return globalThis.crypto?.randomUUID?.()
    ?? `${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
}

export class BusinessError extends Error {
  constructor(message: string, readonly code: string, readonly fields: Record<string, string> = {}) {
    super(message);
  }
}

export async function businessRequest<T>(fetcher: AuthFetch, suffix = '', init?: RequestInit) {
  const base = process.env.EXPO_PUBLIC_API_BASE_URL?.trim().replace(/\/$/, '');
  if (!base) throw new BusinessError('Business service is unavailable.', 'UNAVAILABLE');
  const response = await fetcher(`${base}/api/v1/me/businesses${suffix}`, init);
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.data) {
    const message = response.status >= 500 ? 'Business service is temporarily unavailable.'
      : response.status === 401 || response.status === 403 ? 'Business access could not be authorized.'
      : result.error?.message ?? 'The Business request could not be completed.';
    throw new BusinessError(message, result.error?.code ?? 'UNAVAILABLE',
      Object.fromEntries((result.error?.fields ?? []).map((entry: { field: string; message: string }) => [entry.field, entry.message])));
  }
  return result as { data: T; page?: { nextCursor: string | null } };
}

export function businessMessage(error: unknown) {
  return error instanceof TypeError ? 'Check your internet connection and try again.'
    : error instanceof Error ? error.message : 'Please try again.';
}
