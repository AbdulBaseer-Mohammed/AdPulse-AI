export function getCurrencySymbol(currency?: string | null): string {
  switch ((currency || "USD").toUpperCase()) {
    case "INR":
      return "₹";
    case "EUR":
      return "€";
    case "GBP":
      return "£";
    default:
      return "$";
  }
}

export function formatMoney(
  amount: number | string | null | undefined,
  currency?: string | null,
  maxFractionDigits = 0
): string {
  const num = Number(amount || 0);
  const code = (currency || "USD").toUpperCase();
  const locale = code === "INR" ? "en-IN" : "en-US";
  const sym = getCurrencySymbol(code);
  return `${sym}${num.toLocaleString(locale, {
    minimumFractionDigits: maxFractionDigits > 0 ? Math.min(2, maxFractionDigits) : 0,
    maximumFractionDigits: maxFractionDigits,
  })}`;
}
