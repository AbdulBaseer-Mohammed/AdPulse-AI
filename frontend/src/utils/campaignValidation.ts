export interface CampaignValidationInput {
  name: string;
  product_or_service: string;
  total_budget: number;
  daily_budget: number;
  start_date: string;
  end_date?: string | null;
}

export function validateCampaignForm(input: CampaignValidationInput): string | null {
  if (!input.name.trim() || input.name.trim().length < 2) {
    return "Campaign name must be at least 2 characters.";
  }
  if (!input.product_or_service.trim() || input.product_or_service.trim().length < 2) {
    return "Product or service must be at least 2 characters.";
  }
  if (Number.isNaN(input.total_budget) || input.total_budget < 0) {
    return "Total budget must be 0 or greater.";
  }
  if (Number.isNaN(input.daily_budget) || input.daily_budget < 0) {
    return "Daily budget must be 0 or greater.";
  }
  if (input.total_budget > 0 && input.daily_budget > input.total_budget) {
    return "Daily budget cannot exceed total budget.";
  }
  if (!input.start_date) {
    return "Start date is required.";
  }
  if (input.end_date && input.end_date < input.start_date) {
    return "End date cannot be earlier than start date.";
  }
  return null;
}
