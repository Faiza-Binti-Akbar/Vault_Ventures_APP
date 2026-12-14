export type Experience = {
  roleTitle: string; organisation?: string | null; durationMonths?: number | null;
  industryCode?: string | null; startDate?: string | null; endDate?: string | null;
  current?: boolean; description?: string | null;
};
export type Project = {
  title: string; contribution: string; year?: number | null;
  description?: string | null; skillCodes?: string[]; url?: string | null;
};
export type ProfileFields = {
  displayName: string | null;
  headline?: string | null;
  phone?: string | null;
  phoneVerified?: boolean;
  location?: string | null;
  occupation?: string;
  signupIndustry?: string;
  primaryIndustryCode?: string | null;
  relevantExperience?: string | null;
  professionalTitle?: string;
  experienceLevel?: string | null;
  primarySkills?: string[];
  primarySkillCodes?: string[];
  bio: string | null;
  experiences?: Experience[];
  projects?: Project[];
  investorType?: 'large' | 'small_micro' | null;
  availableAmount?: string | null;
  minAmount?: string | null;
  maxAmount?: string | null;
  locationPreference?: string | null;
  involvementLevel?: string | null;
  involvementPreference?: 'passive' | 'advisory' | 'hands_on' | 'flexible' | null;
  availabilityHoursPerWeek?: number | null;
  availabilityCommitment?: 'part_time' | 'full_time' | 'flexible' | null;
  professionalExperienceLevel?: 'entry' | 'experienced' | 'expert' | null;
  availableFrom?: string | null;
  compensationType?: 'salary' | 'equity' | 'hybrid' | null;
  compensationMin?: string | null;
  compensationMax?: string | null;
  equityPct?: string | null;
  industries?: string[];
  stagePreference?: string | null;
  riskPreference?: string | null;
  skills?: { code: string; proficiency: string }[];
};
export type ParticipantProfile = {
  roleCode: 'founder' | 'investor' | 'professional';
  profileFields: ProfileFields;
  completeness:
    | { calculationStatus: 'pending_definition'; percentage: null }
    | { calculationStatus: 'demo'; percentage: number; missing: string[];
        actions?: { label: string; section: 'personal' | 'experience' | 'investor' | 'professional' }[] };
};
type AuthFetch = (path: string, init?: RequestInit) => Promise<Response>;

function baseUrl() {
  const value = process.env.EXPO_PUBLIC_API_BASE_URL?.trim();
  if (!value) throw new Error('Your profile service is temporarily unavailable.');
  return value.replace(/\/$/, '');
}
async function parse(response: Response): Promise<ParticipantProfile> {
  const envelope = await response.json().catch(() => ({})) as { data?: ParticipantProfile; error?: { message?: string; fields?: { field?: string; message?: string }[] } };
  if (!response.ok || !envelope.data) {
    const message = response.status === 503
      ? 'This profile feature is temporarily unavailable. Please try again later.'
      : envelope.error?.message ?? 'Your profile could not be loaded.';
    const error = new Error(message) as Error & { fieldErrors?: Record<string, string> };
    error.fieldErrors = Object.fromEntries((envelope.error?.fields ?? []).filter((item) => item.field && item.message).map((item) => [item.field as string, item.message as string]));
    throw error;
  }
  return envelope.data;
}
export async function getMyProfile(authFetch: AuthFetch) {
  return parse(await authFetch(`${baseUrl()}/api/v1/me/profile`));
}
export async function getHeldRoles(authFetch: AuthFetch) {
  const response = await authFetch(`${baseUrl()}/api/v1/me/roles`);
  if (!response.ok) throw new Error('Enrolled roles could not be loaded.');
  const { data, meta } = await response.json() as {
    data: { roleCode: ParticipantProfile['roleCode'] }[]; meta?: { roleManagementAvailable?: boolean };
  };
  return { roles: data.map(({ roleCode }) => roleCode), canManage: meta?.roleManagementAvailable === true };
}
export async function changeProfileRole(authFetch: AuthFetch, roleCode: ParticipantProfile['roleCode'], enroll: boolean) {
  const endpoint = enroll ? 'roles' : 'active-role';
  const response = await authFetch(`${baseUrl()}/api/v1/me/${endpoint}`, {
    method: enroll ? 'POST' : 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ roleCode }),
  });
  if (!response.ok) {
    const result = await response.json().catch(() => ({})) as { error?: { message?: string } };
    throw new Error(result.error?.message ?? 'Could not update your participant role.');
  }
}
export async function updateMyProfile(authFetch: AuthFetch, fields: Partial<ProfileFields>, role: ParticipantProfile['roleCode']) {
  return parse(await authFetch(`${baseUrl()}/api/v1/me/profile`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json', 'X-Profile-Role': role }, body: JSON.stringify(fields),
  }));
}

export type CatalogEntry = { code: string; label: string };
export async function requestProfilePhoto(authFetch: AuthFetch, method: 'GET' | 'PUT' | 'DELETE' = 'GET', body?: string, kind: 'photo' | 'cover' = 'photo') {
  const response = await authFetch(`${baseUrl()}/api/v1/me/profile/${kind}`, {
    method, body, headers: body === undefined ? undefined : { 'Content-Type': 'text/plain;charset=UTF-8' },
  });
  if (response.status === 204) return undefined;
  const payload = await response.json().catch(() => ({})) as {
    data?: { mediaType: string; base64: string } | null; error?: { message?: string };
  };
  if (!response.ok) {
    const message = response.status === 503
      ? 'Profile photos are temporarily unavailable. Please try again later.'
      : payload.error?.message ?? 'Your profile photo could not be updated.';
    throw new Error(message);
  }
  return payload.data ? `data:${payload.data.mediaType};base64,${payload.data.base64}` : undefined;
}
export async function getProfileCatalog(authFetch: AuthFetch, list: string): Promise<CatalogEntry[]> {
  const response = await authFetch(`${baseUrl()}/api/v1/reference-data/${list}`);
  if (!response.ok) throw new Error('Profile reference lists are unavailable.');
  const { data } = await response.json() as { data: CatalogEntry[] };
  return data;
}
