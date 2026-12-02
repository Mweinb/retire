import { describe, expect, it } from 'vitest';
import {
  ACCOUNT_TYPE_OPTIONS, allOtherAccountNames,
  applyMarriageToAccounts, cardAccount, commitAccounts, defaultAccountName, duplicateAccountNames,
  isAutoAccountName, isPretaxType, isRothType, newAccount, personLabels,
  setAccountOwner, setAccountType, supportsEmployerContrib, syncAutoAccountNames,
  uniqueDefaultName, volatilityChoice, yearAtAge,
} from '../../src/lib/plan/accountCard';
import { getDefaultData } from '../../src/lib/plan/defaults';
import type { Account, Plan } from '../../src/lib/plan/types';

const ids = () => {
  let n = 0;
  return (type: string) => `acc_${type}_${++n}`;
};

function plan(overrides: Partial<Plan> = {}): Plan {
  return Object.assign(getDefaultData('2026-01-15'), {
    user_name: 'Pat', user_age: 55, user_retirement_age: 62, user_age_death: 92,
    is_married: true, spouse_name: 'Sam', spouse_age: 50, spouse_retirement_age: 60, spouse_age_death: 95,
    current_year: 2026, accounts: [],
  }, overrides);
}

describe('person labels', () => {
  it('falls back like getPersonLabels', () => {
    const p = personLabels(plan({ user_name: '  ', spouse_name: '', user_age: 0, current_year: undefined }));
    expect(p.userName).toBe('You');
    expect(p.spouseName).toBe('Spouse');
    expect(p.userAge).toBe(60); // parseInt(...) || 60
    expect(p.currentYear).toBe(2026);
  });

  it('gives calendar years for ages', () => {
    const p = personLabels(plan());
    expect(yearAtAge(60, false, p)).toBe(2031);
    expect(yearAtAge(60, true, p)).toBe(2036);
    expect(yearAtAge(10, false, p)).toBeNull();
    expect(yearAtAge('', false, p)).toBeNull();
    expect(yearAtAge(60, true, { ...p, isMarried: false })).toBe(2031);
  });
});

describe('card defaults', () => {
  it('numbers duplicate default names', () => {
    expect(uniqueDefaultName('Roth IRA / 401(k)', [])).toBe('Roth IRA / 401(k)');
    expect(uniqueDefaultName('Roth IRA / 401(k)', ['roth ira / 401(k)', 'Roth IRA / 401(k) 2'])).toBe('Roth IRA / 401(k) 3');
  });

  it('fills a new account', () => {
    const p = plan({ accounts: [{ name: "Pat's 401(k)" }] });
    expect(newAccount(p, ids())).toEqual({
      id: 'acc_pretax_1', name: "Pat's 401(k) 2", type: 'pretax', owner: 'user',
      balance: 0, contrib_amount: 0, contrib_freq: 'annual', contrib_start_age: 55,
      contrib_end_age_type: 'retirement', contrib_end_age_specified: 62, contrib_adjust_inflation: true,
      employer_contrib_amount: 0, employer_contrib_freq: 'annual', employer_contrib_is_roth: false,
      return_mean: 6.0, return_std: 10.0, hsa_for_medical: true, dividend_yield: 2.0, qualified_dividend_pct: 85.0,
      interest_yield: 0.0, capital_gains_dist_rate: 0.5, cost_basis_ratio: 70.0, is_community_property: false,
    });
  });

  it('builds concise single and married default names without "You\'s"', () => {
    const single = personLabels(plan({ is_married: false, user_name: 'You' }));
    expect(defaultAccountName('pretax', 'user', single, [])).toBe('401(k)');
    expect(defaultAccountName('roth', 'user', single, [])).toBe('Roth 401(k)');
    expect(defaultAccountName('pretax_ira', 'user', single, [])).toBe('Traditional IRA');
    expect(defaultAccountName('roth_ira', 'user', single, [])).toBe('Roth IRA');
    expect(defaultAccountName('taxable', 'user', single, [])).toBe('Taxable Brokerage');
    expect(defaultAccountName('hsa', 'user', single, [])).toBe('HSA');
    expect(defaultAccountName('inherited_pretax', 'user', single, [])).toBe('Inherited Traditional IRA');
    expect(defaultAccountName('inherited_roth', 'user', single, [])).toBe('Inherited Roth IRA');

    const marriedDefaultYou = personLabels(plan({ is_married: true, user_name: 'You', spouse_name: 'Spouse' }));
    expect(defaultAccountName('pretax', 'user', marriedDefaultYou, [])).toBe('Your 401(k)');
    expect(defaultAccountName('pretax', 'spouse', marriedDefaultYou, [])).toBe("Spouse's 401(k)");
    expect(defaultAccountName('taxable', 'user', marriedDefaultYou, [])).toBe('Joint Taxable Brokerage');

    const married = personLabels(plan());
    expect(defaultAccountName('pretax', 'user', married, [])).toBe("Pat's 401(k)");
    expect(defaultAccountName('pretax', 'spouse', married, [])).toBe("Sam's 401(k)");
    expect(defaultAccountName('taxable', 'user', married, [])).toBe('Joint Taxable Brokerage');
    expect(defaultAccountName('taxable', 'spouse', married, [])).toBe("Sam's Taxable Brokerage");
  });

  it('checks all other retirement and balance sheet accounts for uniqueness', () => {
    const p = plan({
      accounts: [
        { id: 'a1', name: "Pat's 401(k)", type: 'pretax', owner: 'user' },
        { id: 'a2', name: "Pat's Roth 401(k)", type: 'roth', owner: 'user' },
      ],
      balance_sheet: {
        periods: ['2026-01-15'],
        current_period: '2026-01-15',
        categories: {
          pretax: { accounts: [{ id: 'a1', name: "Pat's 401(k)" }] },
          emergency: { accounts: [{ id: 'emg_1', name: "Pat's HSA" }] },
          goals: { goal_groups: [{ name: 'Goal', accounts: [{ id: 'g_1', name: "Pat's Roth IRA" }] }] },
        },
      },
    });
    const othersForFirst = allOtherAccountNames(p, { index: 0, id: 'a1' });
    expect(othersForFirst).toEqual(["Pat's Roth 401(k)", "Pat's HSA", "Pat's Roth IRA"]);
    setAccountType(p.accounts![0], 'roth', personLabels(p), othersForFirst);
    expect(p.accounts![0].name).toBe("Pat's Roth 401(k) 2");
    setAccountType(p.accounts![0], 'hsa', personLabels(p), allOtherAccountNames(p, { index: 0, id: 'a1' }));
    expect(p.accounts![0].name).toBe("Pat's HSA 2");
  });

  it('uses owner- and type-specific defaults', () => {
    const p = personLabels(plan());
    const acc = cardAccount({ type: 'cash', owner: 'spouse', contrib_end_age_type: 'age' }, p, [], ids());
    expect(acc).toMatchObject({
      type: 'taxable', name: "Sam's Taxable Brokerage", contrib_start_age: 50, contrib_end_age_specified: 60,
      contrib_end_age_type: 'spouse_specified', return_mean: 5.0, return_std: 8.0,
    });
    expect(cardAccount({ contrib_end_age_type: 'age' }, p, [], ids()).contrib_end_age_type).toBe('user_specified');
    expect(cardAccount({ is_community_property: 'true' as unknown as boolean }, p, [], ids()).is_community_property).toBe(true);
  });

  it('keeps existing values and unknown keys', () => {
    const p = personLabels(plan());
    const acc = cardAccount({ id: 'x', name: '', balance: 5, hsa_for_medical: false, institution: 'Vanguard' }, p, [], ids());
    expect(acc).toMatchObject({ id: 'x', name: '', balance: 5, hsa_for_medical: false, institution: 'Vanguard' });
  });
});

describe('owner and marriage', () => {
  it('moves the end-age choice with the owner', () => {
    const acc: Account = { contrib_end_age_type: 'retirement' };
    setAccountOwner(acc, 'spouse');
    expect(acc).toMatchObject({ owner: 'spouse', contrib_end_age_type: 'spouse_retirement' });
    acc.contrib_end_age_type = 'spouse_specified';
    setAccountOwner(acc, 'user');
    expect(acc.contrib_end_age_type).toBe('user_specified');
    acc.contrib_end_age_type = 'first_death';
    setAccountOwner(acc, 'spouse');
    expect(acc.contrib_end_age_type).toBe('first_death');
  });

  it('updates untouched default names on type, owner, and demographic changes without overwriting custom names', () => {
    const p = plan();
    const people = personLabels(p);

    const autoAcc: Account = { id: 'a1', name: "Pat's 401(k)", type: 'pretax', owner: 'user', contrib_end_age_type: 'retirement' };
    setAccountType(autoAcc, 'roth', people, []);
    expect(autoAcc).toMatchObject({ type: 'roth', name: "Pat's Roth 401(k)" });
    setAccountOwner(autoAcc, 'spouse', people, []);
    expect(autoAcc).toMatchObject({ owner: 'spouse', name: "Sam's Roth 401(k)", contrib_end_age_type: 'spouse_retirement' });
    setAccountType(autoAcc, 'taxable', people, []);
    expect(autoAcc.name).toBe("Sam's Taxable Brokerage");
    setAccountOwner(autoAcc, 'user', people, []);
    expect(autoAcc.name).toBe('Joint Taxable Brokerage');

    // Legacy slash-list defaults also update when edited
    const legacyAcc: Account = { id: 'a2', name: '401(k) / 403(b) / SIMPLE IRA', type: 'pretax', owner: 'user' };
    expect(isAutoAccountName(legacyAcc.name, 'pretax', 'user', people)).toBe(true);
    setAccountType(legacyAcc, 'roth', people, ["Pat's Roth 401(k)"]);
    expect(legacyAcc.name).toBe("Pat's Roth 401(k) 2");

    // Custom names (and mismatched type/name fixtures) are never overwritten
    const customAcc: Account = { id: 'a3', name: 'Fidelity 401(k)', type: 'pretax', owner: 'user' };
    const mismatchedAcc: Account = { id: 'a4', name: "Pat's Roth IRA", type: 'roth', owner: 'user' };
    setAccountType(customAcc, 'roth', people, []);
    setAccountOwner(customAcc, 'spouse', people, []);
    setAccountType(mismatchedAcc, 'taxable', people, []);
    expect(customAcc.name).toBe('Fidelity 401(k)');
    expect(mismatchedAcc.name).toBe("Pat's Roth IRA");

    // Demographic name changes and marriage toggles round-trip cleanly
    p.accounts = [
      { id: 'u1', name: "Pat's 401(k)", type: 'pretax', owner: 'user' },
      { id: 's1', name: "Sam's 401(k)", type: 'pretax', owner: 'spouse' },
      customAcc,
    ];
    let prev = personLabels(p);
    p.user_name = 'Alex';
    p.spouse_name = 'Jordan';
    syncAutoAccountNames(p, prev);
    expect(p.accounts.map((a) => a.name)).toEqual(["Alex's 401(k)", "Jordan's 401(k)", 'Fidelity 401(k)']);

    prev = personLabels(p);
    p.is_married = false;
    syncAutoAccountNames(p, prev);
    expect(p.accounts.map((a) => a.name)).toEqual(['401(k)', '401(k) 2', 'Fidelity 401(k)']);

    prev = personLabels(p);
    p.is_married = true;
    syncAutoAccountNames(p, prev);
    expect(p.accounts.map((a) => a.name)).toEqual(["Alex's 401(k)", "Jordan's 401(k)", 'Fidelity 401(k)']);
  });

  it('sets spouse choices aside when single and restores them', () => {
    const a: Account = { contrib_end_age_type: 'spouse_retirement' };
    const b: Account = { contrib_end_age_type: 'spouse_specified' };
    const c: Account = { contrib_end_age_type: 'first_death' };
    applyMarriageToAccounts([a, b, c], false);
    // "First Death" is couple-only too: the single person's card can't show it.
    expect([a, b, c].map((x) => x.contrib_end_age_type)).toEqual(['retirement', 'retirement', 'retirement']);
    b.contrib_end_age_type = 'user_specified'; // changed while single: kept
    applyMarriageToAccounts([a, b, c], true);
    expect([a, b, c].map((x) => x.contrib_end_age_type)).toEqual(['spouse_retirement', 'user_specified', 'first_death']);
  });
});

describe('volatility and duplicates', () => {
  it('maps standard deviations to choices', () => {
    expect(volatilityChoice(4.5)).toBe('low');
    expect([8, 9.5, 10, 10.05].map(volatilityChoice)).toEqual(['moderate', 'moderate', 'moderate', 'moderate']);
    expect(volatilityChoice(16)).toBe('high');
    expect(volatilityChoice(12)).toBe('custom');
  });

  it('finds duplicate names case-insensitively', () => {
    expect(duplicateAccountNames([{ name: 'IRA' }, { name: ' ira ' }, { name: 'Roth' }, { name: '' }, { name: '' }])).toEqual(['IRA']);
    expect(duplicateAccountNames([])).toEqual([]);
  });
});

describe('commitAccounts (parse_account_rows)', () => {
  it('applies the save rules', () => {
    const p = plan({
      is_married: false,
      accounts: [
        { id: 'a', name: '  ', type: 'roth', owner: 'spouse', contrib_start_age: 40, contrib_end_age_type: 'spouse_specified',
          balance: null as unknown as number, dividend_yield: null as unknown as number, cost_basis_ratio: undefined },
        { id: 'b', name: 'Brokerage', type: 'taxable', contrib_start_age: 58, dividend_yield: '' as unknown as number,
          contrib_adjust_inflation: 'true' as unknown as boolean },
      ],
    });
    commitAccounts(p, ids());
    const [a, b] = p.accounts!;
    expect(a).toMatchObject({
      name: 'User Roth Account', owner: 'user', contrib_start_age: 55, contrib_end_age_type: 'retirement',
      balance: 0, dividend_yield: 0.0, cost_basis_ratio: 70.0,
    });
    expect(b).toMatchObject({ contrib_start_age: 58, dividend_yield: 2.0, contrib_adjust_inflation: true });
  });

  it('keeps spouse ownership for a married couple', () => {
    const p = plan({ accounts: [{ id: 'a', name: 'IRA', owner: 'spouse', contrib_start_age: 45, contrib_end_age_type: 'spouse_retirement' }] });
    commitAccounts(p, ids());
    expect(p.accounts![0]).toMatchObject({ owner: 'spouse', contrib_start_age: 50, contrib_end_age_type: 'spouse_retirement' });
  });

  it('clears employer contributions and Roth match flag on ineligible account types', () => {
    const p = plan({
      accounts: [
        { id: '1', name: 'Trad IRA', type: 'pretax_ira', employer_contrib_amount: 5000, employer_contrib_freq: 'monthly', employer_contrib_is_roth: true },
        { id: '2', name: 'Roth IRA', type: 'roth_ira', employer_contrib_amount: 4000, employer_contrib_is_roth: true },
        { id: '3', name: 'Taxable', type: 'taxable', employer_contrib_amount: 2000, employer_contrib_is_roth: true },
        { id: '4', name: 'Inh', type: 'inherited_pretax', employer_contrib_amount: 1000, employer_contrib_is_roth: true },
        { id: '5', name: '401k', type: 'pretax', employer_contrib_amount: 3000, employer_contrib_freq: 'monthly', employer_contrib_is_roth: true },
        { id: '6', name: 'Roth 401k', type: 'roth', employer_contrib_amount: 2500, employer_contrib_freq: 'annual', employer_contrib_is_roth: true },
        { id: '7', name: 'HSA', type: 'hsa', employer_contrib_amount: 1000, employer_contrib_freq: 'one-time', employer_contrib_is_roth: true },
      ],
    });
    commitAccounts(p, ids());
    const byId = Object.fromEntries(p.accounts!.map((a) => [a.id, a]));
    expect(byId['1'].employer_contrib_amount).toBe(0);
    expect(byId['1'].employer_contrib_is_roth).toBe(false);
    expect(byId['2'].employer_contrib_amount).toBe(0);
    expect(byId['2'].employer_contrib_is_roth).toBe(false);
    expect(byId['3'].employer_contrib_amount).toBe(0);
    expect(byId['3'].employer_contrib_is_roth).toBe(false);
    expect(byId['4'].employer_contrib_amount).toBe(0);
    expect(byId['4'].employer_contrib_is_roth).toBe(false);
    expect(byId['5']).toMatchObject({ employer_contrib_amount: 3000, employer_contrib_freq: 'monthly', employer_contrib_is_roth: false });
    expect(byId['6']).toMatchObject({ employer_contrib_amount: 2500, employer_contrib_freq: 'annual', employer_contrib_is_roth: true });
    expect(byId['7']).toMatchObject({ employer_contrib_amount: 1000, employer_contrib_freq: 'one-time', employer_contrib_is_roth: false });
  });
});

describe('ACCOUNT_TYPE_OPTIONS and predicates', () => {
  it('has expected dropdown labels and separated IRAs', () => {
    const map = Object.fromEntries(ACCOUNT_TYPE_OPTIONS.map((o) => [o.value, o.label]));
    expect(map.pretax).toBe('Pre-Tax (401k / 403b / SIMPLE IRA)');
    expect(map.pretax_ira).toBe('Pre-Tax (Traditional) IRA');
    expect(map.roth).toBe('Roth (Roth 401k / Roth 403b / Roth SIMPLE IRA)');
    expect(map.roth_ira).toBe('Roth IRA');
    expect(map.taxable).toBe('Taxable (Brokerage / Savings)');
    expect(map.hsa).toBe('Health Savings Account (HSA)');
    expect(map.inherited_pretax).toBe('Inherited Pre-Tax (Traditional / 401k / 403b / SIMPLE IRA)');
    expect(map.inherited_roth).toBe('Inherited Roth (Roth IRA / Roth 401k / Roth 403b / Roth SIMPLE IRA)');
  });

  it('classifies tax buckets and employer contribution eligibility', () => {
    expect(['pretax', 'pretax_ira'].every(isPretaxType)).toBe(true);
    expect(['roth', 'roth_ira', 'hsa'].some(isPretaxType)).toBe(false);
    expect(['roth', 'roth_ira'].every(isRothType)).toBe(true);
    expect(['pretax', 'pretax_ira', 'hsa'].some(isRothType)).toBe(false);
    expect(['pretax', 'roth', 'hsa'].every(supportsEmployerContrib)).toBe(true);
    expect(['pretax_ira', 'roth_ira', 'taxable', 'inherited_pretax', 'inherited_roth'].some(supportsEmployerContrib)).toBe(false);
  });
});

