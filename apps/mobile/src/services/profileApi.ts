export type Experience = { roleTitle: string; organisation?: string | null; durationMonths?: number | null };
export type ProfileFields = {
  displayName: string | null;
  bio: string | null;
  experiences?: Experience[];
  investorType?: 'large' | 'small_micro' | null;
  availableAmount?: string | null;
  minAmount?: string | null;
  maxAmount?: string | null;
  locationPreference?: string | null;
  involvementLevel?: string | null;
  availabilityHoursPerWeek?: number | null;
  availableFrom?: string | null;
  compensationType?: 'salary' | 'equity' | 'hybrid' | null;
  compensationMin?: string | null;
  compensationMax?: string | null;
  equityPct?: string | null;
};
export type ParticipantProfile = {
  roleCode: 'founder' | 'investor' | 'professional';
  profileFields: ProfileFields;
  completeness: { calculationStatus: 'pending_definition'; percentage: null };
};
type AuthFetch = (path: string, init?: RequestInit) => Promise<Response>;

function baseUrl() {
  const value = process.env.EXPO_PUBLIC_API_BASE_URL?.trim();
  if (!value) throw new Error('API address is not configured.');
  return value.replace(/\/$/, '');
}
async function parse(response: Response): Promise<ParticipantProfile> {
  const envelope = await response.json().catch(() => ({})) as { data?: ParticipantProfile; error?: { message?: string; fields?: { field?: string; message?: string }[] } };
  if (!response.ok || !envelope.data) {
    const error = new Error(envelope.error?.message ?? 'Profile request could not be completed.') as Error & { fieldErrors?: Record<string, string> };
    error.fieldErrors = Object.fromEntries((envelope.error?.fields ?? []).filter((item) => item.field && item.message).map((item) => [item.field as string, item.message as string]));
    throw error;
  }
  return envelope.data;
}
export async function getMyProfile(authFetch: AuthFetch) {
  return parse(await authFetch(`${baseUrl()}/api/v1/me/profile`));
}
export async function updateMyProfile(authFetch: AuthFetch, fields: Partial<ProfileFields>) {
  return parse(await authFetch(`${baseUrl()}/api/v1/me/profile`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(fields) }));
}
