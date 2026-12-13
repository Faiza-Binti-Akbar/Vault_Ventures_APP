import { createContext, useContext, useMemo, useRef, type PropsWithChildren } from 'react';

import { changeProfileRole, getHeldRoles, getMyProfile, type ParticipantProfile } from '../services/profileApi';
import { getAuthenticatedParticipant } from '../services/authApi';

export const roleLabel = {
  founder: 'Founder',
  investor: 'Investor',
  professional: 'Skilled Professional',
};

export async function readWorkspace(fetcher: Parameters<typeof getMyProfile>[0]) {
  const [profile, membership] = await Promise.all([getMyProfile(fetcher), getHeldRoles(fetcher)]);
  if (!Object.hasOwn(roleLabel, profile.roleCode) || !membership.roles.includes(profile.roleCode)) {
    throw new Error('Your active workspace could not be confirmed.');
  }
  return profile;
}

const WorkspaceContext = createContext<{
  readDashboard: typeof readDashboard;
  change: typeof changeProfileRole;
} | undefined>(undefined);

async function readDashboard(fetcher: Parameters<typeof getMyProfile>[0], accountId: string) {
  const [profile, participant] = await Promise.all([
    readWorkspace(fetcher), getAuthenticatedParticipant(fetcher),
  ]);
  if (participant.accountId !== accountId) throw new Error('Workspace account could not be confirmed.');
  return { profile, participant };
}

export function WorkspaceProvider({ children }: PropsWithChildren) {
  const pending = useRef<Promise<void> | null>(null);
  const revision = useRef(0);
  const controls = useMemo(() => ({
    async readDashboard(fetcher: Parameters<typeof getMyProfile>[0], accountId: string) {
      while (pending.current) await pending.current.catch(() => undefined);
      const startedAt = revision.current;
      const dashboard = await readDashboard(fetcher, accountId);
      if (startedAt !== revision.current) throw new Error('Workspace changed during loading.');
      return dashboard;
    },
    async change(fetcher: Parameters<typeof getMyProfile>[0], role: ParticipantProfile['roleCode'], enroll: boolean) {
      if (pending.current) throw new Error('A role update is already in progress.');
      revision.current += 1;
      const request = changeProfileRole(fetcher, role, enroll);
      pending.current = request;
      try {
        await request;
      } finally {
        pending.current = null;
      }
    },
  }), []);
  return <WorkspaceContext.Provider value={controls}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace() {
  const workspace = useContext(WorkspaceContext);
  if (!workspace) throw new Error('Workspace provider is missing.');
  return workspace;
}
