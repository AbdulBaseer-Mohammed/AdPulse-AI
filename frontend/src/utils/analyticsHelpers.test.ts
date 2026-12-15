import assert from "node:assert/strict";
import test from "node:test";
import { formatMoney, getCurrencySymbol } from "./currency.ts";

test("getCurrencySymbol returns expected symbols", () => {
  assert.equal(getCurrencySymbol("INR"), "₹");
  assert.equal(getCurrencySymbol("USD"), "$");
  assert.equal(getCurrencySymbol("EUR"), "€");
});

test("formatMoney handles zero and null safely", () => {
  assert.equal(formatMoney(0, "INR", 0), "₹0");
  assert.equal(formatMoney(null, "USD", 2), "$0.00");
});
