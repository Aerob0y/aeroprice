/**
 * x^e with Decimal's own power, each answer kept (ENG-029): discounting raises the same few rates to the same few
 * times over and over, and a power that is not a whole number is slow. An answer depends on x and e alone, so a kept
 * one is exactly the one that would be worked out again.
 */
import { Decimal } from "./decimal.js";
import { fastPow } from "./fastPow.js";

const LIMIT = 20_000;

/** A function of two Decimals that keeps its answers. */
export function keepAnswers(f: (x: Decimal, e: Decimal) => Decimal): (x: Decimal, e: Decimal) => Decimal {
  const kept = new Map<string, Decimal>();
  return (x, e) => {
    const key = `${x.toString()}^${e.toString()}`;
    let out = kept.get(key);
    if (out === undefined) {
      if (kept.size >= LIMIT) kept.clear();
      kept.set(key, (out = f(x, e)));
    }
    return out;
  };
}

export const keptPow = keepAnswers(fastPow);
