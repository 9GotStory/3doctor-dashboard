/** Age groups in the registry of each unit. */
export const AGE_COLORS = { aged60: '#1e2e5c', aged15To59: '#8798d6', under15: '#c9d3f0' } as const;

/** The pyramid tells only those aged 60 and over from the rest. */
export const UNDER60_COLOR = AGE_COLORS.aged15To59;

export const DEPENDENCY_COLORS = {
  social: '#c9d3f0',
  homebound: '#6c80c9',
  bedridden: '#1e2e5c',
} as const;

export const GROUPED = { name: 'จัดกลุ่มแล้ว', color: '#2b3f86' };
/** Hollow, as something that is not there yet. */
export const UNGROUPED = { name: 'ยังไม่ได้จัดกลุ่ม', color: '#eef2fa', edge: '#8798d6' };
