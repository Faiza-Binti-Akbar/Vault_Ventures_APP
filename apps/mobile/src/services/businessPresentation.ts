export const businessStatusLabel: Record<string,string> = {draft:'Draft',pending_review:'Pending review',rejected:'Rejected',approved:'Approved',published:'Published',unpublished:'Unpublished'};
export const lifecycleEventLabel: Record<string,string> = {submit:'Submitted for review',withdraw:'Submission withdrawn',content_edit:'Business information updated',unpublish:'Listing unpublished',publish:'Listing published'};
export function lifecycleMessage(status:string,eligible:boolean) {
  if(status==='pending_review') return 'Your Business has been submitted and remains private while awaiting Admin review.';
  if(['draft','rejected'].includes(status)) return eligible
    ? 'Your Business is ready to submit. It will remain private until authorized Admin review becomes available.'
    : 'Complete the following requirements before submitting your Business for review.';
  return `${businessStatusLabel[status] ?? 'Status unavailable'}. Publication requires authorized Admin integration.`;
}
