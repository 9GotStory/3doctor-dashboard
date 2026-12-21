/**
 * Re-exports canonical Thai fiscal year utilities from `@shared/budget-year`
 * so client, Worker, and CLI scripts share a single source of truth.
 */
export {
  buildDashboardBudgetYears,
  buildSyncBudgetYears,
  getCurrentBudgetYear,
  MAX_BUDGET_YEAR,
  MIN_BUDGET_YEAR,
  normalizeBudgetYear,
} from '@shared/budget-year';
