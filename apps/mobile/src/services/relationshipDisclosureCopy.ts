import type { ConnectionDisclosure } from './relationshipApi';

export function stage3AccessMessage(access: ConnectionDisclosure | undefined) {
  if (access?.authorizationState === 'pending') return 'Stage 2 access is pending Founder review. The document list below shows whether a Pitch Deck is currently available.';
  if (access?.authorizationState === 'revoked') return 'Stage 2 access was revoked. Later-stage documents remain locked unless current server authorization allows them.';
  if (access?.connectionStatus === 'closed') return 'This Connection is closed. Protected document reads are unavailable.';
  if (access?.authorizationState === 'declined') return 'The Stage 2 request was declined. Stage 3 remains locked.';
  if (access?.stage3?.status === 'active' && access.stage3.available) return 'Stage 3 access is authorized for this Connection. The document list below shows whether a current Pitch Deck is available.';
  if (access?.unavailableReason) return `Access status is unavailable: ${access.unavailableReason}`;
  if (access?.stage3?.status === 'ready') return 'Stage 3 prerequisites are met, but its information remains restricted until current server authorization is confirmed. Check document availability below.';
  const reason = access?.stage3?.reason;
  if (reason && !/Phase 06\.5|protected-file controls are not yet available/i.test(reason)) return reason;
  return 'Stage 3 is locked until current server-side access requirements are met. The document list below shows any unavailable document and its current reason.';
}

export function stage4AccessMessage(access: ConnectionDisclosure | undefined) {
  if (access?.stage4?.status === 'revoked') return 'Stage 4 access was revoked. The Business Plan remains unavailable unless a new valid Founder authorization is recorded.';
  if (access?.connectionStatus === 'closed') return 'This Connection is closed. Protected document reads are unavailable.';
  if (access?.authorizationState === 'pending') return 'Access is pending Founder review. Stage 4 remains locked.';
  if (access?.stage4?.status === 'authorized') {
    if (access.stage4.accessAvailable) return 'Stage 4 is authorized for this viewer. The document list below shows whether a current Business Plan is available.';
    return `Stage 4 authorization is recorded, but Business Plan access is currently unavailable${access.stage4.reason ? `: ${access.stage4.reason}` : '.'} Check the document list below for its current availability.`;
  }
  if (access?.unavailableReason) return `Access status is unavailable: ${access.unavailableReason}`;
  return access?.stage4?.reason || 'Stage 4 is locked until current Stage 3 eligibility and explicit Founder authorization are confirmed. The document list below shows any unavailable document and its current reason.';
}
