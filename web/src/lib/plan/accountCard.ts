// Account cards on the Enter page: the defaults and cross-field rules of enter.js
// addAccountCard / updateSpouseDropdownOptions, and the save rules of
// parse_account_rows (core/forms.py).
import { getBool, getFloat, getInt } from './coerce';
import { title } from './pyutil';
import { isSpouseChoice, singleChoice, syncSpouseChoice } from './spouseChoice';
import type { Account, Plan } from './types';

/** Names and ages as the page labels them (enter.js getPersonLabels). */
export interface People {
  userName: string;
  spouseName: string;
  userAge: number;
  spouseAge: number;
  userRetAge: number;
  spouseRetAge: number;
  userDeathAge: number;
  spouseDeathAge: number;
  isMarried: boolean;
  currentYear: number;
}

const intOr = (v: unknown, d: number): number => {
  const n = Math.trunc(Number(v));
  return Number.isFinite(n) && n !== 0 ? n : d; // parseInt(...) || d
};

export function personLabels(plan: Plan): People {
  return {
    userName: String(plan.user_name ?? '').trim() || 'You',
    spouseName: String(plan.spouse_name ?? '').trim() || 'Spouse',
    userAge: intOr(plan.user_age, 60),
    spouseAge: intOr(plan.spouse_age, 60),
    userRetAge: intOr(plan.user_retirement_age, 65),
    spouseRetAge: intOr(plan.spouse_retirement_age, 65),
    userDeathAge: intOr(plan.user_age_death, 90),
    spouseDeathAge: intOr(plan.spouse_age_death, 90),
    isMarried: !!plan.is_married,
    currentYear: intOr(plan.current_year, 2026),
  };
}

export type CardType =
  | 'pretax'
  | 'pretax_ira'
  | 'roth'
  | 'roth_ira'
  | 'taxable'
  | 'hsa'
  | 'inherited_pretax'
  | 'inherited_roth';

export const ACCOUNT_TYPE_OPTIONS: { value: CardType; label: string }[] = [
  { value: 'pretax', label: 'Pre-Tax (401k / 403b / SIMPLE IRA)' },
  { value: 'pretax_ira', label: 'Pre-Tax (Traditional) IRA' },
  { value: 'roth', label: 'Roth (Roth 401k / Roth 403b / Roth SIMPLE IRA)' },
  { value: 'roth_ira', label: 'Roth IRA' },
  { value: 'taxable', label: 'Taxable (Brokerage / Savings)' },
  { value: 'hsa', label: 'Health Savings Account (HSA)' },
  { value: 'inherited_pretax', label: 'Inherited Pre-Tax (Traditional / 401k / 403b / SIMPLE IRA)' },
  { value: 'inherited_roth', label: 'Inherited Roth (Roth IRA / Roth 401k / Roth 403b / Roth SIMPLE IRA)' },
];

export const isPretaxType = (type: unknown): boolean => type === 'pretax' || type === 'pretax_ira';
export const isRothType = (type: unknown): boolean => type === 'roth' || type === 'roth_ira';
export const isInheritedType = (type: unknown): boolean => type === 'inherited_pretax' || type === 'inherited_roth';
export const supportsEmployerContrib = (type: unknown): boolean => type === 'pretax' || type === 'roth' || type === 'hsa';

const BASE_NAMES: Record<string, string> = {
  pretax: '401(k)',
  pretax_ira: 'Traditional IRA',
  roth: 'Roth 401(k)',
  roth_ira: 'Roth IRA',
  hsa: 'HSA',
  taxable: 'Taxable Brokerage',
  inherited_pretax: 'Inherited Traditional IRA',
  inherited_roth: 'Inherited Roth IRA',
};

const LEGACY_BASE_NAMES: Record<string, string[]> = {
  pretax: ['401(k) / 403(b) / SIMPLE IRA'],
  roth: ['Roth 401(k) / 403(b) / Roth SIMPLE IRA'],
  hsa: ['Health Savings Account (HSA)'],
  inherited_pretax: ['Inherited IRA'],
};

const SHEET_ACCOUNT_CATS = ['pretax', 'roth', 'taxable', 'hsa', 'emergency', 'daily', 'other'] as const;

function possessive(name: string): string {
  const trimmed = name.trim();
  if (!trimmed || trimmed.toLowerCase() === 'you') return 'Your';
  return `${trimmed}'s`;
}

export function accountBaseName(type: string, owner: string, people: People): string {
  const normType = type === 'cash' ? 'taxable' : type;
  const base = BASE_NAMES[normType] ?? BASE_NAMES.taxable;
  if (!people.isMarried) return base;
  if (normType === 'taxable' && owner !== 'spouse') return `Joint ${base}`;
  const ownerLabel = owner === 'spouse' ? people.spouseName : people.userName;
  return `${possessive(ownerLabel)} ${base}`;
}

function stripNumericSuffix(raw: string): string {
  return raw.trim().replace(/(?:\s+\([2-9]\d*\)|\s+[2-9]\d*)$/, '').trim();
}

function candidateAutoBases(type: string, owner: string, people: People): Set<string> {
  const normType = type === 'cash' ? 'taxable' : type;
  const bases = [BASE_NAMES[normType] ?? BASE_NAMES.taxable, ...(LEGACY_BASE_NAMES[normType] ?? [])];
  const prefixes = new Set<string>(['']);
  if (owner === 'spouse') {
    prefixes.add(`${possessive(people.spouseName)} `);
    prefixes.add(`${people.spouseName}'s `);
    prefixes.add("Spouse's ");
  } else {
    prefixes.add(`${possessive(people.userName)} `);
    prefixes.add(`${people.userName}'s `);
    prefixes.add('Your ');
    if (normType === 'taxable') prefixes.add('Joint ');
  }
  const out = new Set<string>();
  out.add(accountBaseName(normType, owner, people).toLowerCase());
  for (const b of bases) {
    for (const p of prefixes) out.add(`${p}${b}`.trim().toLowerCase());
  }
  return out;
}

/** True when `name` is unset or matches an untouched default name for `(type, owner, people)`. */
export function isAutoAccountName(name: unknown, type: string, owner: string, people: People): boolean {
  if (name === undefined || name === null) return true;
  const trimmed = String(name).trim();
  if (!trimmed) return false;
  const stem = stripNumericSuffix(trimmed).toLowerCase();
  return candidateAutoBases(type, owner, people).has(stem);
}

/** `baseName`, or `baseName N` with the first N from 2 not already used (case-insensitive). */
export function uniqueDefaultName(baseName: string, existingNames: string[]): string {
  const used = new Set(existingNames.map((n) => (n || '').trim().toLowerCase()));
  if (!used.has(baseName.trim().toLowerCase())) return baseName;
  let i = 2;
  while (used.has(`${baseName} ${i}`.trim().toLowerCase())) i++;
  return `${baseName} ${i}`;
}

export function defaultAccountName(type: string, owner: string, people: People, existingNames: string[]): string {
  return uniqueDefaultName(accountBaseName(type, owner, people), existingNames);
}

/** Names of every other account in `plan.accounts` and `plan.balance_sheet` (including non-retirement rows). */
export function allOtherAccountNames(
  plan: Plan | null | undefined,
  exclude: { index?: number | null; id?: string | null } = {},
): string[] {
  const names: string[] = [];
  const excludeId = exclude.id ? String(exclude.id).trim() : '';
  const accounts = plan?.accounts ?? [];
  accounts.forEach((acc, idx) => {
    if (exclude.index !== undefined && exclude.index !== null && idx === exclude.index) return;
    const id = acc?.id ? String(acc.id).trim() : '';
    if (excludeId && id === excludeId) return;
    const name = String(acc?.name ?? '').trim();
    if (name) names.push(name);
  });

  const cats = (plan?.balance_sheet as Record<string, any> | undefined)?.categories;
  if (cats && typeof cats === 'object') {
    const pushSheetAcc = (a: unknown) => {
      if (!a || typeof a !== 'object') return;
      const rec = a as Record<string, unknown>;
      const id = rec.id ? String(rec.id).trim() : '';
      if (excludeId && id === excludeId) return;
      const name = String(rec.name ?? '').trim();
      if (name) names.push(name);
    };
    for (const cat of SHEET_ACCOUNT_CATS) {
      const list = cats[cat]?.accounts;
      if (Array.isArray(list)) for (const a of list) pushSheetAcc(a);
    }
    const groups = cats.goals?.goal_groups;
    if (Array.isArray(groups)) {
      for (const g of groups) {
        if (Array.isArray(g?.accounts)) for (const a of g.accounts) pushSheetAcc(a);
      }
    }
  }
  return names;
}

export type IdMaker = (type: string) => string;

export const newAccountId: IdMaker = (type) =>
  `acc_${type}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

const SPECIFIED_END = ['age', 'user_specified', 'spouse_specified'];

/** True when the end-age type uses the specified-age field. */
export const endAgeIsSpecified = (endType: unknown): boolean => SPECIFIED_END.includes(endType as string);

/**
 * An account with every field a card shows, filled with the card's defaults
 * (enter.js addAccountCard). "cash" becomes "taxable" and the legacy "age" end type
 * becomes the owner's "specified" choice, as the card's selects show them. Keys the
 * card doesn't know about are kept.
 */
export function cardAccount(data: Account, people: People, existingNames: string[], makeId: IdMaker = newAccountId): Account {
  const rawType = (data.type as string) || 'pretax';
  const type = rawType === 'cash' ? 'taxable' : rawType;
  const owner = (data.owner as string) || 'user';
  const isSpouse = owner === 'spouse';
  const def = <T>(v: T | undefined, d: T): T => (v !== undefined ? v : d);
  let endType = (data.contrib_end_age_type as string) || (isSpouse ? 'spouse_retirement' : 'retirement');
  if (endType === 'age') endType = isSpouse ? 'spouse_specified' : 'user_specified';
  const lowRisk = type === 'taxable' || type === 'hsa';
  return {
    ...data,
    id: data.id || makeId(type),
    name: def(data.name, defaultAccountName(type, owner, people, existingNames)),
    type,
    owner,
    balance: def(data.balance, 0),
    contrib_amount: def(data.contrib_amount, 0),
    contrib_freq: data.contrib_freq || 'annual',
    employer_contrib_amount: def(data.employer_contrib_amount, 0),
    employer_contrib_freq: data.employer_contrib_freq || 'annual',
    employer_contrib_is_roth: data.employer_contrib_is_roth === true || (data.employer_contrib_is_roth as unknown) === 'true',
    contrib_start_age: def(data.contrib_start_age, isSpouse ? people.spouseAge : people.userAge),
    contrib_end_age_type: endType,
    contrib_end_age_specified: def(data.contrib_end_age_specified, isSpouse ? people.spouseRetAge : people.userRetAge),
    contrib_adjust_inflation: def(data.contrib_adjust_inflation, true),
    return_mean: def(data.return_mean, lowRisk ? 5.0 : 6.0),
    return_std: def(data.return_std, lowRisk ? 8.0 : 10.0),
    hsa_for_medical: def(data.hsa_for_medical, true),
    dividend_yield: def(data.dividend_yield, 2.0),
    qualified_dividend_pct: def(data.qualified_dividend_pct, 85.0),
    interest_yield: def(data.interest_yield, 0.0),
    capital_gains_dist_rate: def(data.capital_gains_dist_rate, 0.5),
    cost_basis_ratio: def(data.cost_basis_ratio, 70.0),
    is_community_property: data.is_community_property === true || (data.is_community_property as unknown) === 'true',
    ...(isInheritedType(type) || data.death_year !== undefined ? {
      death_year: def(data.death_year, people.currentYear),
      inherited_rule: def(data.inherited_rule, 'ten_year'),
      decedent_passed_rbd: def(data.decedent_passed_rbd, false),
      distribution_strategy: def(data.distribution_strategy, 'rmd_only'),
      decedent_birth_year: def(data.decedent_birth_year, null),
      spouse_table: def(data.spouse_table, 'single'),
    } : {}),
  };
}

/** A new, empty account card (the Add Account button). */
export function newAccount(plan: Plan, makeId: IdMaker = newAccountId): Account {
  return cardAccount({}, personLabels(plan), allOtherAccountNames(plan), makeId);
}

/** Changing a card's type updates its name when it is still an untouched default. */
export function setAccountType(acc: Account, newType: string, people: People, existingNames: string[]): void {
  const prevType = (acc.type as string) || 'pretax';
  const owner = (acc.owner as string) || 'user';
  if (prevType !== newType && isAutoAccountName(acc.name, prevType, owner, people)) {
    acc.name = defaultAccountName(newType, owner, people, existingNames);
  }
  acc.type = newType;
}

/** Changing a card's owner moves its end-age choice to the same choice for the new owner, and updates untouched default names. */
export function setAccountOwner(acc: Account, owner: string, people?: People, existingNames?: string[]): void {
  const prevOwner = (acc.owner as string) || 'user';
  const type = (acc.type as string) || 'pretax';
  if (people && existingNames && prevOwner !== owner && isAutoAccountName(acc.name, type, prevOwner, people)) {
    acc.name = defaultAccountName(type, owner, people, existingNames);
  }
  acc.owner = owner;
  const t = acc.contrib_end_age_type;
  if (owner === 'spouse') {
    if (t === 'retirement') acc.contrib_end_age_type = 'spouse_retirement';
    if (t === 'user_specified') acc.contrib_end_age_type = 'spouse_specified';
  } else {
    if (t === 'spouse_retirement') acc.contrib_end_age_type = 'retirement';
    if (t === 'spouse_specified') acc.contrib_end_age_type = 'user_specified';
  }
}

/**
 * Refresh any untouched auto-generated account names when household names or marital status change.
 */
export function syncAutoAccountNames(plan: Plan, prevPeople: People): void {
  const nextPeople = personLabels(plan);
  if (
    prevPeople.userName === nextPeople.userName &&
    prevPeople.spouseName === nextPeople.spouseName &&
    prevPeople.isMarried === nextPeople.isMarried
  ) {
    return;
  }
  const accounts = plan.accounts ?? [];
  for (let i = 0; i < accounts.length; i++) {
    const acc = accounts[i];
    if (!acc) continue;
    const type = (acc.type as string) || 'pretax';
    const owner = (acc.owner as string) || 'user';
    if (!isAutoAccountName(acc.name, type, owner, prevPeople)) continue;
    acc.name = defaultAccountName(type, owner, nextPeople, allOtherAccountNames(plan, { index: i, id: acc.id }));
  }
}

/**
 * Unticking Married moves each spouse-based end-age choice to "retirement";
 * ticking it again restores the original unless the user has since changed it.
 */
/**
 * Contribution end ages only a couple has: the spouse-based ones and "First Death".
 * The single person's card doesn't offer them (Django's form then saved the default,
 * "retirement").
 */
export const isCoupleEndAge = (v: unknown): boolean => isSpouseChoice(v) || v === 'first_death';

export function applyMarriageToAccounts(accounts: Account[] | undefined, married: boolean): void {
  for (const acc of accounts ?? []) syncSpouseChoice(acc, 'contrib_end_age_type', married, 'retirement', isCoupleEndAge);
}

export type Volatility = 'low' | 'moderate' | 'high' | 'custom';

export const VOLATILITY_PRESETS: Record<Exclude<Volatility, 'custom'>, number> = { low: 4.5, moderate: 9.5, high: 16.0 };

/** Which volatility choice a standard deviation shows as (8% and 10% count as moderate). */
export function volatilityChoice(std: unknown): Volatility {
  const s = Number(std);
  const near = (v: number) => Math.abs(s - v) < 0.1;
  if (near(4.5)) return 'low';
  if (near(9.5) || near(10.0) || near(8.0)) return 'moderate';
  if (near(16.0)) return 'high';
  return 'custom';
}

/** Names used by more than one account (case-insensitive), as first typed. */
export function duplicateAccountNames(accounts: Account[] | undefined): string[] {
  const seen = new Map<string, { raw: string; count: number }>();
  for (const acc of accounts ?? []) {
    const raw = String(acc?.name ?? '').trim();
    if (!raw) continue;
    const key = raw.toLowerCase();
    const entry = seen.get(key);
    if (entry) entry.count += 1;
    else seen.set(key, { raw, count: 1 });
  }
  return [...seen.values()].filter((e) => e.count > 1).map((e) => e.raw);
}

/** The calendar year in which the owner reaches `age` (the cards' "Year N" hints). */
export function yearAtAge(age: unknown, spouse: boolean, people: People): number | null {
  const a = Math.trunc(Number(age));
  if (!Number.isFinite(a) || a < 18 || a > 120) return null;
  const base = spouse && people.isMarried ? people.spouseAge : people.userAge;
  return people.currentYear + (a - base);
}

/**
 * Save the account cards as enter_view does: each card's fields (with the card
 * defaults) go through parse_account_rows, which forces the owner to "user" when
 * single, names blank accounts, applies per-type defaults to cleared fields and keeps
 * contribution start ages at or after the owner's present age. Replaces the list.
 */
export function commitAccounts(plan: Plan, makeId: IdMaker = newAccountId): void {
  const people = personLabels(plan);
  const married = getBool(plan.is_married);
  const userAge = getInt(plan.user_age, 60);
  const userRet = getInt(plan.user_retirement_age, 65);
  const spouseAge = getInt(plan.spouse_age, 60);
  const spouseRet = getInt(plan.spouse_retirement_age, 65);

  const cards: Account[] = [];
  for (const acc of plan.accounts ?? []) {
    cards.push(cardAccount(acc ?? {}, people, cards.map((c) => String(c.name ?? '')), makeId));
  }

  plan.accounts = cards.map((card, i) => {
    const type = card.type as string;
    const owner = married ? (card.owner as string) : 'user';
    const spouse = owner === 'spouse' && married;
    // A single person's couple-only end-age choices were moved to "retirement" on the page.
    const endType = singleChoice(card.contrib_end_age_type as string, married, 'retirement', isCoupleEndAge);
    const defStart = spouse ? spouseAge : userAge;
    const defRet = spouse ? spouseRet : userRet;
    const taxable = type === 'taxable';
    const name = String(card.name ?? '').trim();
    const fallbackName = type === 'pretax_ira'
      ? `${title(owner)} Traditional IRA`
      : type === 'roth_ira'
        ? `${title(owner)} Roth IRA`
        : `${title(owner)} ${title(type)} Account`;
    return {
      ...card,
      id: String(card.id ?? '').trim() || `acc_row_${i + 1}`,
      name: name || fallbackName,
      type,
      owner,
      balance: getFloat(card.balance, 0.0),
      contrib_amount: getFloat(card.contrib_amount, 0.0),
      contrib_freq: card.contrib_freq,
      employer_contrib_amount: supportsEmployerContrib(type) ? getFloat(card.employer_contrib_amount, 0.0) : 0.0,
      employer_contrib_freq: card.employer_contrib_freq || 'annual',
      employer_contrib_is_roth: type === 'roth' ? getBool(card.employer_contrib_is_roth) : false,
      contrib_start_age: Math.max(defStart, getInt(card.contrib_start_age, defStart)),
      contrib_end_age_type: endType,
      contrib_end_age_specified: getInt(card.contrib_end_age_specified, defRet),
      contrib_adjust_inflation: getBool(card.contrib_adjust_inflation),
      return_mean: getFloat(card.return_mean, 6.0),
      return_std: getFloat(card.return_std, 10.0),
      hsa_for_medical: getBool(card.hsa_for_medical),
      dividend_yield: getFloat(card.dividend_yield, taxable ? 2.0 : 0.0),
      qualified_dividend_pct: getFloat(card.qualified_dividend_pct, taxable ? 85.0 : 0.0),
      interest_yield: getFloat(card.interest_yield, 0.0),
      capital_gains_dist_rate: getFloat(card.capital_gains_dist_rate, taxable ? 0.5 : 0.0),
      cost_basis_ratio: getFloat(card.cost_basis_ratio, taxable ? 70.0 : 100.0),
      is_community_property: card.is_community_property === true,
    };
  });
}
