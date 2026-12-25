/**
 * x^e to the 34 digits of `Decimal`, much faster than Decimal's own power for an exponent that is not a whole number
 * (ENG-029): discounting to a date, and the rate-of-return search, need thousands of them. Worked as exp(e ln x) in
 * whole-number (BigInt) arithmetic with about 30 spare digits, then rounded as Decimal rounds. Where the spare digits
 * are too close to a rounding boundary to be sure, or x or e is outside the usual range, Decimal's own power answers,
 * so the result is always the one `x.pow(e)` gives.
 */
import { Decimal } from "./decimal.js";

const BITS = 240n;
const ONE = 1n << BITS;
const DIGITS = 34;
/** Halvings of the exponent before its series, undone by as many squarings. */
const HALVINGS = 10n;
/** Digits looked at past the 34th to tell which way to round, and how near a boundary is too near. */
const SPARE = 10n ** 20n;
const NEAR = 10n ** 4n;

/** A Decimal of ordinary size as a fixed-point whole number (rounded down). */
function fixed(d: Decimal): bigint {
  const text = d.toFixed();
  const negative = text.startsWith("-");
  const digits = negative ? text.slice(1) : text;
  const dot = digits.indexOf(".");
  const places = dot < 0 ? 0 : digits.length - dot - 1;
  const whole = BigInt(dot < 0 ? digits : digits.slice(0, dot) + digits.slice(dot + 1));
  const value = (whole << BITS) / 10n ** BigInt(places);
  return negative ? -value : value;
}

/** ln x = 2 atanh((x - 1) / (x + 1)), for x from 0.5 to 2. */
function ln(x: bigint): bigint {
  const z = ((x - ONE) << BITS) / (x + ONE);
  const square = (z * z) >> BITS;
  let term = z;
  let sum = z;
  for (let n = 3n; term !== 0n && term !== -1n; n += 2n) {
    term = (term * square) >> BITS;
    sum += term / n;
  }
  return 2n * sum;
}

function exp(w: bigint): bigint {
  const small = w >> HALVINGS;
  let term = ONE;
  let sum = ONE;
  for (let n = 1n; term !== 0n && term !== -1n; n++) {
    term = ((term * small) >> BITS) / n;
    sum += term;
  }
  for (let i = 0n; i < HALVINGS; i++) sum = (sum * sum) >> BITS;
  return sum;
}

let lastX: Decimal | null = null;
let lastLn = 0n;

/** Exactly `x.pow(e)`. */
export function fastPow(x: Decimal, e: Decimal): Decimal {
  if (e.isInteger() || !x.gte("0.5") || !x.lte(2) || x.equals(1) || !e.abs().lte(100) || e.abs().lt("1e-6")) return x.pow(e);
  if (lastX !== x) {
    lastLn = ln(fixed(x));
    lastX = x;
  }
  const value = exp((fixed(e) * lastLn) >> BITS);
  // The place of the first digit, by comparing with powers of ten: value is between 2^-100 and 2^100.
  let whole = value >> BITS;
  let places = DIGITS - 1;
  if (whole > 0n) places -= whole.toString().length - 1;
  else {
    let up = value;
    while (whole === 0n) {
      up *= 10n;
      whole = up >> BITS;
      places++;
    }
  }
  const scaled = (value * 10n ** BigInt(places) * SPARE) >> BITS;
  let digits = scaled / SPARE;
  const rest = scaled % SPARE;
  const half = SPARE / 2n;
  const fromHalf = rest > half ? rest - half : half - rest;
  if (rest < NEAR || SPARE - rest < NEAR || fromHalf < NEAR) return x.pow(e);
  if (rest > half) digits += 1n;
  return new Decimal(`${digits}e${-places}`);
}
