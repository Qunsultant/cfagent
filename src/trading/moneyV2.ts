/**
 * `big.js`-backed decimal arithmetic helpers for order/money boundaries (#7348 / #7352).
 */
import Big from "big.js";

/** Add decimal string/number values without binary IEEE-754 float drift. */
export function addMoneyUsd(a: string | number, b: string | number): string {
  return new Big(a).plus(new Big(b)).toFixed(2);
}

/** Multiply unit price/debit * quantity/multiplier and round HALF_UP to 2 decimal places (`USD`). */
export function multiplyMoneyUsd(unitPrice: string | number, quantity: string | number): string {
  return new Big(unitPrice).times(new Big(quantity)).round(2, Big.roundHalfUp).toFixed(2);
}

/** Divide total USD by quantity and round HALF_UP to 2 decimal places (`USD`). */
export function divideMoneyUsd(totalUsd: string | number, divisor: string | number): string {
  const d = new Big(divisor);
  if (d.eq(0)) return "0.00";
  return new Big(totalUsd).div(d).round(2, Big.roundHalfUp).toFixed(2);
}
