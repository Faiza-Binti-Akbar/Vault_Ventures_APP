import type { ParticipantProfile } from '../services/profileApi';

export function isDashboardOnboarding(completion: ParticipantProfile['completeness']) {
  return completion.calculationStatus === 'demo' && completion.percentage < 20;
}

export function identityStatus(tier: number) {
  switch (tier) {
    case 0: return 'Tier 0 · Identity not verified';
    case 1: return 'Tier 1 · Identity verified';
    case 2: return 'Tier 2 · Track record verified';
    default: return 'Identity status unavailable';
  }
}
