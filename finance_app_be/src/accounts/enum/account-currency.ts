export const ACCOUNT_CURRENCIES = ['COP', 'USD'] as const;

export type AccountCurrency = (typeof ACCOUNT_CURRENCIES)[number];
