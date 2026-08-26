import Decimal from 'decimal.js';
import type { ValueTransformer } from 'typeorm';

export class DecimalTransformer implements ValueTransformer {
  to(
    value: Decimal | number | string | null | undefined,
  ): string | null | undefined {
    if (value === null) {
      return null;
    }
    if (value === undefined) {
      return undefined;
    }
    return new Decimal(value).toString();
  }
  from(value: string | null | undefined): Decimal | null | undefined {
    if (value === null) {
      return null;
    }
    if (value === undefined) {
      return undefined;
    }
    return new Decimal(value);
  }
}
