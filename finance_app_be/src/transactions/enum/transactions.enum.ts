/** Stored values determine which account and category relations are required. */
export enum TransactionType {
  INCOME = 'income',
  EXPENSE = 'expense',
  TRANSFER = 'transfer',
}

export enum TransactionStatus {
  COMPLETED = 'completed',
  // Reserved for reversals. The current API only creates completed movements.
  REVERSED = 'reversed',
}
