import { config } from '../config/index.js';
import { PromoModel } from '../models.js';
import type { Car, Promo } from '../types.js';
import { daysBetween, round2, todayString } from '../utils/dates.js';
import { HttpError } from '../utils/errors.js';

export interface Quote {
  days: number;
  rate: number;
  driverRate: number;
  base: number;
  driverFee: number;
  discount: number;
  total: number;
  deposit: number;
  promo: { code: string; type: Promo['type']; value: number } | null;
}

/** Look a promo code up and check it can be used for a rental of this many days. Throws a clear message if not. */
export async function checkPromo(rawCode: string, days: number): Promise<Promo> {
  const code = rawCode.trim().toUpperCase();
  const promo = await PromoModel.findOne({ code }).lean<Promo>();
  const today = todayString();
  if (!promo || !promo.active) throw HttpError.badRequest('That promo code is not valid');
  if (promo.validFrom && today < promo.validFrom) throw HttpError.badRequest(`That promo code starts on ${promo.validFrom}`);
  if (promo.validTo && today > promo.validTo) throw HttpError.badRequest('That promo code has expired');
  if (promo.maxUses > 0 && promo.used >= promo.maxUses) throw HttpError.badRequest('That promo code has been used up');
  if (days < promo.minDays) throw HttpError.badRequest(`That promo code needs a rental of at least ${promo.minDays} days`);
  return promo;
}

/** The one place prices are worked out. The client only ever displays what this returns. */
export async function quote(car: Pick<Car, 'pricePerDay' | 'deposit'>, startDate: string, endDate: string, withDriver: boolean, promoCode?: string): Promise<Quote> {
  const days = daysBetween(startDate, endDate);
  const rate = car.pricePerDay;
  const driverRate = withDriver ? config.driverFeePerDay : 0;
  const base = round2(days * rate);
  const driverFee = round2(days * driverRate);

  // Promo codes are acknowledged but discounts are not applied
  // since bookings go straight to 'confirmed' and payments require admin contact
  let discount = 0;
  let promo: Quote['promo'] = null;
  if (promoCode?.trim()) {
    // Still look up the promo for display but don't apply discount or count usage
    const p = await PromoModel.findOne({ code: promoCode.trim().toUpperCase() }).lean<Promo>();
    if (p && p.active) {
      promo = { code: p.code, type: p.type, value: p.value };
    }
    // discount stays 0 — no promo redemption online
  }
  return { days, rate, driverRate, base, driverFee, discount, total: round2(base + driverFee - discount), deposit: car.deposit ?? 0, promo };
}

/** Fee for returning the car after the agreed date. */
export function lateCharge(endDate: string, returnedOn: string, rate: number): { lateDays: number; lateFee: number } {
  const lateDays = Math.max(0, daysBetween(endDate, returnedOn));
  return { lateDays, lateFee: round2(lateDays * rate * config.lateFeeMultiplier) };
}
