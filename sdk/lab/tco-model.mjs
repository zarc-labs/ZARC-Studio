/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// LIC-015 — Total-cost-of-ownership comparison model (pure calculation code).
//
// The methodology document is docs/licensing/tco-comparison-methodology.md; this
// module is the executable formula definitions behind it. Pure data and rules:
// no file system, no clock, no network. Every input is bounded and every
// out-of-domain input is refused rather than clamped, so a comparison can never
// silently compare numbers the methodology does not define.
//
// All amounts are plain numbers in one declared currency; the model compares
// relative cost, never prices. Figures are planning estimates, not quotations.

export const TCO_SCHEMA = 'zarc-studio.tco-model/1';

export const TCO_LIMITS = Object.freeze({
  horizonYears: Object.freeze({ min: 1, max: 10 }),
  discountRate: Object.freeze({ min: 0, max: 0.5 }),
  options: Object.freeze({ min: 1, max: 8 }),
  categories: Object.freeze({ min: 1, max: 16 }),
  amount: Object.freeze({ min: 0, max: 1e12 }),
  idLength: 64,
  categoryLabelLength: 64
});

const fail = message => { throw new TypeError(message); };
const require = (ok, message) => { if (!ok) fail(message); };
const id = value => typeof value === 'string' && value.length <= TCO_LIMITS.idLength && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(value);
const amount = value => Number.isFinite(value) && value >= TCO_LIMITS.amount.min && value <= TCO_LIMITS.amount.max;
const exact = (value, keys) => value !== null && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));

// Discounted annuity factor: sum_{t=1..n} (1+r)^-t. The r=0 limit is the plain
// sum n, evaluated directly so no division by zero ever occurs.
export function annuityFactor(discountRate, horizonYears) {
  require(Number.isSafeInteger(horizonYears) && horizonYears >= TCO_LIMITS.horizonYears.min && horizonYears <= TCO_LIMITS.horizonYears.max,
    'horizonYears must be an integer year count inside the published domain');
  require(Number.isFinite(discountRate) && discountRate >= TCO_LIMITS.discountRate.min && discountRate <= TCO_LIMITS.discountRate.max,
    'discountRate must be a finite rate inside the published domain');
  if (discountRate === 0) return horizonYears;
  let factor = 0;
  for (let year = 1; year <= horizonYears; year++) factor += Math.pow(1 + discountRate, -year);
  return factor;
}

export function validateTcoOption(option) {
  if (!exact(option, ['optionId', 'currency', 'categories'])) fail('an option must carry exactly optionId, currency and categories');
  if (!id(option.optionId)) fail('optionId must be a bounded identifier');
  if (typeof option.currency !== 'string' || !/^[A-Z]{3}$/.test(option.currency)) fail('currency must be a three-letter code');
  if (!Array.isArray(option.categories) || option.categories.length < TCO_LIMITS.categories.min || option.categories.length > TCO_LIMITS.categories.max)
    fail('categories must list between 1 and 16 cost categories');
  const seen = new Set();
  for (const category of option.categories) {
    if (!exact(category, ['category', 'upfront', 'annual', 'oneOffLicense'])) fail('a category must carry exactly category, upfront, annual and oneOffLicense');
    if (typeof category.category !== 'string' || !category.category.trim() || category.category.length > TCO_LIMITS.categoryLabelLength)
      fail('category must be a non-empty label of at most 64 characters');
    if (seen.has(category.category)) fail('category labels must not repeat within one option');
    seen.add(category.category);
    for (const field of ['upfront', 'annual', 'oneOffLicense'])
      if (!amount(category[field])) fail('upfront, annual and oneOffLicense must be finite amounts inside the published domain');
  }
  return option;
}

// Net present value of one option over the horizon:
//   NPV = sum_over_categories ( upfront + oneOffLicense + annual * annuityFactor(r, n) )
export function optionTco(option, { horizonYears, discountRate }) {
  validateTcoOption(option);
  const factor = annuityFactor(discountRate, horizonYears);
  let npv = 0;
  for (const category of option.categories) npv += category.upfront + category.oneOffLicense + category.annual * factor;
  if (!Number.isFinite(npv)) fail('the computed NPV overflowed the published amount domain');
  return {
    optionId: option.optionId,
    currency: option.currency,
    npv,
    annualized: npv / horizonYears,
    annuityFactor: factor
  };
}

// Deterministic comparison: ranked by NPV ascending, ties broken by optionId
// lexicographic order, so a second run with the same inputs reproduces the result.
export function compareTco(options, { horizonYears, discountRate }) {
  if (!Array.isArray(options) || options.length < TCO_LIMITS.options.min || options.length > TCO_LIMITS.options.max)
    fail('options must list between 1 and 8 comparison options');
  const currencies = new Set(options.map(option => {
    validateTcoOption(option);
    return option.currency;
  }));
  if (currencies.size !== 1) fail('all compared options must declare the same currency; mixed-currency comparison is refused');
  if (new Set(options.map(option => option.optionId)).size !== options.length) fail('optionId must not repeat');
  const ranked = options
    .map(option => optionTco(option, { horizonYears, discountRate }))
    .sort((a, b) => (a.npv - b.npv) || a.optionId.localeCompare(b.optionId));
  return {
    schema: TCO_SCHEMA,
    horizonYears,
    discountRate,
    currency: options[0].currency,
    ranked: ranked.map((result, index) => ({ rank: index + 1, ...result })),
    estimateClass: 'PLANNING ESTIMATE — not a quotation and not a procurement commitment'
  };
}