import { describe, expect, it } from 'vitest';
import {
  calculateIncomeBenefitMultiplier,
  calculateIncomeGrowthFactor,
  extractSimInputs,
  getBucketContributionsForYear,
  prepareNumbaInputs,
} from '../src/lib/engine/inputs';
import { prepareEnterPlan } from '../src/lib/plan/commit';
import { getDefaultData } from '../src/lib/plan/defaults';
import { deepClose, expectPlanFixture, fixtureIndex, loadFixture, loadPlanFixture } from './fixtures';

describe('extract_sim_inputs / prepare_numba_inputs', () => {
  for (const { name } of fixtureIndex().plans) {
    describe(name, () => {
      const { plan } = loadPlanFixture(name, 'imported');

      it('extractSimInputs matches inputs.json', () => {
        expectPlanFixture(extractSimInputs(plan), name, 'inputs');
      });

      it('does not mutate the plan', () => {
        const before = JSON.stringify(plan);
        extractSimInputs(plan);
        expect(JSON.stringify(plan)).toBe(before);
      });

      it('prepareNumbaInputs matches numba_inputs.json', () => {
        const nb = prepareNumbaInputs(extractSimInputs(plan));
        expectPlanFixture(nb, name, 'numba_inputs');
      });
    });
  }
});

describe('income helpers grid', () => {
  const f = loadFixture('functions', 'income.json');

  it(`growth factor matches ${f.growth.length} cases`, () => {
    for (const c of f.growth) {
      const cx = f.ctx[c.ctx];
      const got = calculateIncomeGrowthFactor(f.growth_items[c.item], c.t, cx.user_age, cx.user_ret_age, cx.is_married,
        cx.spouse_age, cx.spouse_ret_age, cx.user_age_death, cx.spouse_age_death, f.inflation_rate, null,
        c.custom ? f.custom_inflation_rates : null);
      expect(deepClose(got, c.out), JSON.stringify(c)).toBeNull();
    }
  });

  it(`benefit multiplier matches ${f.mult.length} cases`, () => {
    for (const c of f.mult) {
      const a = c.args;
      const got = calculateIncomeBenefitMultiplier(f.mult_items[c.item], a[0], a[1], a[2], a[3], a[4], a[5], a[6]);
      expect(deepClose(got, c.out, 0), JSON.stringify(c)).toBeNull();
    }
  });
});

describe('employee/employer contributions and IRA types', () => {
  function planWith(accounts: any[], overrides: Record<string, any> = {}) {
    const p = Object.assign(getDefaultData('2026-01-15'), {
      user_name: 'Pat',
      user_age: 40,
      user_retirement_age: 65,
      user_age_death: 90,
      is_married: false,
      current_year: 2026,
      inflation_rate: 0,
      accounts,
      ...overrides,
    });
    prepareEnterPlan(p);
    return p;
  }

  it('combines employee and employer streams across annual, monthly, and one-time frequencies', () => {
    const p = planWith([
      {
        id: '1', name: '401k', type: 'pretax', owner: 'user', balance: 100000,
        contrib_amount: 1000, contrib_freq: 'monthly',
        employer_contrib_amount: 5000, employer_contrib_freq: 'annual',
        contrib_start_age: 40, contrib_end_age_type: 'retirement', contrib_adjust_inflation: false,
      },
      {
        id: '2', name: 'HSA', type: 'hsa', owner: 'user', balance: 5000,
        contrib_amount: 200, contrib_freq: 'monthly',
        employer_contrib_amount: 1000, employer_contrib_freq: 'one-time',
        contrib_start_age: 41, contrib_end_age_type: 'retirement', contrib_adjust_inflation: false,
      },
    ]);
    const sim = extractSimInputs(p);
    const nb = prepareNumbaInputs(sim);
    // t=0 -> age 40 (pretax starts, HSA starts at 41)
    expect(getBucketContributionsForYear(0, sim)).toMatchObject({ pretaxUser: 17000, hsaUser: 0 });
    expect(nb.c_pre_user[0]).toBe(17000);
    expect(nb.c_hsa_user[0]).toBe(0);
    // t=1 -> age 41 (HSA gets monthly 200*12=2400 plus one-time employer 1000)
    expect(getBucketContributionsForYear(1, sim)).toMatchObject({ pretaxUser: 17000, hsaUser: 3400 });
    expect(nb.c_hsa_user[1]).toBe(3400);
    // t=2 -> age 42 (HSA has only recurring 2400; one-time employer was only at age 41)
    expect(getBucketContributionsForYear(2, sim)).toMatchObject({ pretaxUser: 17000, hsaUser: 2400 });
    expect(nb.c_hsa_user[2]).toBe(2400);
  });

  it('routes Roth employer contributions to owner pre-tax by default, or to Roth when toggled on', () => {
    const baseRoth = {
      id: 'r1', name: 'Roth 401k', type: 'roth', owner: 'user', balance: 50000,
      contrib_amount: 10000, contrib_freq: 'annual',
      employer_contrib_amount: 4000, employer_contrib_freq: 'annual',
      contrib_start_age: 40, contrib_end_age_type: 'retirement', contrib_adjust_inflation: false,
      return_mean: 7.5, return_std: 12.0,
    };
    // Case A: default pre-tax employer match and NO separate pre-tax accounts
    const simDefault = extractSimInputs(planWith([{ ...baseRoth, employer_contrib_is_roth: false }]));
    const cDefault = getBucketContributionsForYear(0, simDefault);
    expect(cDefault.roth).toBe(10000);
    expect(cDefault.pretaxUser).toBe(4000);
    // Ensure pre-tax bucket adopts growth attributes when seeded by Roth match
    expect(simDefault.pretax_data.return_mean).toBe(7.5);
    expect(simDefault.pretax_data.return_std).toBe(12.0);

    // Case B: SECURE 2.0 Roth employer match toggle enabled
    const simRothMatch = extractSimInputs(planWith([{ ...baseRoth, employer_contrib_is_roth: true }]));
    const cRothMatch = getBucketContributionsForYear(0, simRothMatch);
    expect(cRothMatch.roth).toBe(14000);
    expect(cRothMatch.pretaxUser).toBe(0);
  });

  it('routes spouse Roth employer match to spouse pre-tax and ignores employer_contrib on IRAs', () => {
    const p = planWith([
      {
        id: 'sr', name: 'Spouse Roth 403b', type: 'roth', owner: 'spouse', balance: 20000,
        contrib_amount: 6000, contrib_freq: 'annual',
        employer_contrib_amount: 3000, employer_contrib_freq: 'annual',
        employer_contrib_is_roth: false,
        contrib_start_age: 38, contrib_end_age_type: 'spouse_retirement', contrib_adjust_inflation: false,
      },
      {
        id: 'ti', name: 'Trad IRA', type: 'pretax_ira', owner: 'user', balance: 15000,
        contrib_amount: 7000, contrib_freq: 'annual',
        employer_contrib_amount: 9999, // ineligible on IRA; must not count
        contrib_start_age: 40, contrib_end_age_type: 'retirement', contrib_adjust_inflation: false,
      },
      {
        id: 'ri', name: 'Roth IRA', type: 'roth_ira', owner: 'user', balance: 12000,
        contrib_amount: 5000, contrib_freq: 'annual',
        contrib_start_age: 40, contrib_end_age_type: 'retirement', contrib_adjust_inflation: false,
      },
    ], { is_married: true, spouse_name: 'Sam', spouse_age: 38, spouse_retirement_age: 63, spouse_age_death: 92 });
    const sim = extractSimInputs(p);
    expect(getBucketContributionsForYear(0, sim)).toMatchObject({
      pretaxUser: 7000,
      pretaxSpouse: 3000,
      roth: 11000,
    });
  });

  it('defaults omitted social_security user_amount to 0 in prepareNumbaInputs', () => {
    const rawPlan = {
      user_age: 62,
      user_retirement_age: 65,
      user_age_death: 75,
      is_married: false,
      current_year: 2026,
      desired_spending: 40000,
      inflation_rate: 0,
      pretax_assets: { present_balance: 500000, return_mean: 5, return_std: 8 },
    };
    const nbNoBlock = prepareNumbaInputs(extractSimInputs(rawPlan));
    expect(Array.from(nbNoBlock.inc_ss_arr).every((v) => v === 0)).toBe(true);

    const nbEmptyBlock = prepareNumbaInputs(extractSimInputs({ ...rawPlan, social_security: {} }));
    expect(Array.from(nbEmptyBlock.inc_ss_arr).every((v) => v === 0)).toBe(true);
  });
});
