export const SUBSCRIPTION_FREQUENCIES = ['monthly', 'yearly'] as const;

export type SubscriptionFrequency = (typeof SUBSCRIPTION_FREQUENCIES)[number];
