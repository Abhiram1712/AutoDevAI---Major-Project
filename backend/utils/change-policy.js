const APPLYABLE_STATUSES = new Set(['pending', 'approved']);

export const canApplyChange = (status) => APPLYABLE_STATUSES.has(status);

export const changeStatusError = (status) => {
  if (status === 'rejected') return 'Rejected changes cannot be applied';
  if (status === 'stale') return 'Stale changes must be regenerated before applying';
  if (status === 'failed') return 'Failed changes must be regenerated before applying';
  if (status === 'applying') return 'Change is already being applied';
  if (status === 'applied') return 'Change already applied';
  return `Change with status '${status}' cannot be applied`;
};
