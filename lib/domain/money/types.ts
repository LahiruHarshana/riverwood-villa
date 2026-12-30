export type SupportedCurrency = "USD" | "LKR";

export const SUPPORTED_CURRENCIES: readonly SupportedCurrency[] = ["USD", "LKR"] as const;

export type MoneyMinor = {
  amountMinor: number;
  currency: SupportedCurrency;
};

export type ExchangeRateSnapshot = {
  from: SupportedCurrency;
  to: SupportedCurrency;
  rate: string;
  asOf: string;
};
