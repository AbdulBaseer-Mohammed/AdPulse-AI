import assert from "node:assert/strict";
import test from "node:test";
import { validateCampaignForm } from "./campaignValidation.ts";
import { formatMoney } from "./currency.ts";

test("validateCampaignForm accepts valid UrbanStep campaign", () => {
  const err = validateCampaignForm({
    name: "UrbanStep Monsoon Search",
    product_or_service: "TrailRun Pro",
    total_budget: 50000,
    daily_budget: 2000,
    start_date: "2026-12-01",
    end_date: "2026-12-31",
  });
  assert.equal(err, null);
});

test("validateCampaignForm rejects end_date earlier than start_date", () => {
  const err = validateCampaignForm({
    name: "Valid Name",
    product_or_service: "Shoes",
    total_budget: 10000,
    daily_budget: 500,
    start_date: "2026-12-15",
    end_date: "2026-12-01",
  });
  assert.match(err || "", /end date/i);
});

test("validateCampaignForm rejects daily_budget greater than total_budget", () => {
  const err = validateCampaignForm({
    name: "Valid Name",
    product_or_service: "Shoes",
    total_budget: 1000,
    daily_budget: 2500,
    start_date: "2026-12-01",
    end_date: "2026-12-10",
  });
  assert.match(err || "", /daily budget/i);
});

test("formatMoney formats INR with rupee symbol and en-IN grouping", () => {
  const formatted = formatMoney(1458534, "INR", 0);
  assert.ok(formatted.startsWith("₹"));
  assert.equal(formatted, "₹14,58,534");
});
