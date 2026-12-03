import { describe, expect, it } from 'vitest';
import { runDeterministic } from '../src/lib/engine/deterministic';
import { extractSimInputs, prepareNumbaInputs } from '../src/lib/engine/inputs';
import { prepareEnterPlan } from '../src/lib/plan/commit';
import { getDefaultData } from '../src/lib/plan/defaults';
import { expectPlanFixture, fixtureIndex, loadPlanFixture } from './fixtures';

describe('run_deterministic', () => {
  for (const { name } of fixtureIndex().plans) {
    it(`${name}: det_rows match`, () => {
      const { plan } = loadPlanFixture(name, 'imported');
      expectPlanFixture(runDeterministic(plan), name, 'det_rows');
    });
  }
});

describe('deterministic contribution routing parity', () => {
  it('matches MC contribution schedule for employee + employer streams and Roth toggle', () => {
    const mkPlan = (employerIsRoth: boolean) => {
      const p = Object.assign(getDefaultData('2026-01-15'), {
        user_name: 'Pat',
        user_age: 40,
        user_retirement_age: 45,
        user_age_death: 48,
        is_married: false,
        current_year: 2026,
        inflation_rate: 0,
        accounts: [
          {
            id: 'w_roth', name: 'Roth 401k', type: 'roth', owner: 'user', balance: 0,
            contrib_amount: 10000, contrib_freq: 'annual',
            employer_contrib_amount: 500, employer_contrib_freq: 'monthly',
            employer_contrib_is_roth: employerIsRoth,
            contrib_start_age: 40, contrib_end_age_type: 'retirement', contrib_adjust_inflation: false,
            return_mean: 0, return_std: 0,
          },
          {
            id: 'trad_ira', name: 'Trad IRA', type: 'pretax_ira', owner: 'user', balance: 0,
            contrib_amount: 2000, contrib_freq: 'annual',
            contrib_start_age: 40, contrib_end_age_type: 'retirement', contrib_adjust_inflation: false,
            return_mean: 0, return_std: 0,
          },
          {
            id: 'roth_ira', name: 'Roth IRA', type: 'roth_ira', owner: 'user', balance: 0,
            contrib_amount: 3000, contrib_freq: 'one-time',
            contrib_start_age: 40, contrib_end_age_type: 'retirement', contrib_adjust_inflation: false,
            return_mean: 0, return_std: 0,
          },
        ],
      });
      prepareEnterPlan(p);
      return p;
    };

    const pDefault = mkPlan(false);
    const nbDefault = prepareNumbaInputs(extractSimInputs(pDefault));
    const detDefault = runDeterministic(pDefault);
    expect(detDefault[0].contribs).toMatchObject({ pretax: 8000, roth: 13000, total: 21000 });
    expect(detDefault[1].contribs).toMatchObject({ pretax: 8000, roth: 10000, total: 18000 });
    expect(nbDefault.c_pre_user[0]).toBe(detDefault[0].contribs.pretax_user);
    expect(nbDefault.c_roth[0]).toBe(detDefault[0].contribs.roth);
    expect(nbDefault.c_roth[1]).toBe(detDefault[1].contribs.roth);

    const pRoth = mkPlan(true);
    const nbRoth = prepareNumbaInputs(extractSimInputs(pRoth));
    const detRoth = runDeterministic(pRoth);
    expect(detRoth[0].contribs).toMatchObject({ pretax: 2000, roth: 19000, total: 21000 });
    expect(detRoth[1].contribs).toMatchObject({ pretax: 2000, roth: 16000, total: 18000 });
    expect(nbRoth.c_pre_user[0]).toBe(detRoth[0].contribs.pretax_user);
    expect(nbRoth.c_roth[0]).toBe(detRoth[0].contribs.roth);
  });
});

describe('Social Security zero defaults', () => {
  it('produces $0 SS income and no Claim SS milestone when social_security or user_amount is omitted', () => {
    const basePlan = {
      user_age: 65,
      user_retirement_age: 65,
      user_age_death: 70,
      is_married: false,
      current_year: 2026,
      desired_spending: 40000,
      inflation_rate: 0,
      pretax_assets: { present_balance: 500000, return_mean: 5, return_std: 8 },
    };
    const rows = runDeterministic(basePlan);
    expect(rows.every((r) => !('Your Social Security' in r.income_breakdown))).toBe(true);
    expect(rows.every((r) => !r.milestones.some((m: string) => m.includes('Claim SS')))).toBe(true);

    const rowsZero = runDeterministic({
      ...basePlan,
      is_married: true,
      spouse_age: 65,
      spouse_retirement_age: 65,
      spouse_age_death: 70,
      social_security: {
        user_future_entitled: true,
        user_amount: 0,
        user_start_age: 67,
        spouse_future_entitled: true,
        spouse_amount: 0,
        spouse_start_age: 67,
      },
    });
    expect(rowsZero.every((r) => !r.milestones.some((m: string) => m.includes('SS')))).toBe(true);
  });
});

describe('age-65+ standard deduction across aging and first death', () => {
  it('activates indexed $1,650/$3,300 MFJ additions and switches to survivor $2,050 Single addition after death', () => {
    const plan = {
      current_year: 2026,
      user_age: 64,
      user_retirement_age: 64,
      user_age_death: 66,
      is_married: true,
      spouse_age: 63,
      spouse_retirement_age: 63,
      spouse_age_death: 68,
      filing_status: 'joint',
      desired_spending: 10000,
      survivor_spending: 10000,
      adjust_spending_inflation: true,
      inflation_rate: 3,
      // Constant $40,000 real ($40k * 1.03^t nominal) taxable pension, paid regardless of which spouse dies
      income_sources: [
        {
          name: 'Pension',
          amount: 40000,
          frequency: 'annual',
          start_age_type: 'specified',
          start_age_specified: 64,
          end_age_type: 'death',
          subject_to_tax: true,
          has_survivor_benefit: true,
          survivor_benefit_pct: 100,
          adjust_type: 'inflation',
        },
      ],
      pretax_assets: { present_balance: 0, return_mean: 0, return_std: 0 },
      roth_assets: { present_balance: 0, return_mean: 0, return_std: 0 },
      taxable_assets: {
        present_balance: 0, return_mean: 0, return_std: 0,
        dividend_yield: 0, qualified_dividend_pct: 0, interest_yield: 0, capital_gains_dist_rate: 0,
      },
      hsa_assets: { present_balance: 0, return_mean: 0, return_std: 0 },
    };

    const rows = runDeterministic(plan);
    expect(rows).toHaveLength(6);

    // t=0 (64/63): Joint base $32,200 -> taxable $40,000 - $32,200 = $7,800 @ 10% = $780
    expect(rows[0].tax_breakdown.fed_ordinary_tax).toBeCloseTo(780, 6);
    // t=1 (65/64): Joint + 1x$1,650 = $33,850 * 1.03 -> taxable ($40,000 - $33,850) * 1.03 = $6,150 * 1.03 @ 10%
    expect(rows[1].tax_breakdown.fed_ordinary_tax).toBeCloseTo(615 * 1.03, 6);
    // t=2 (66/65): Joint + 2x$1,650 = $35,500 * 1.03^2 -> taxable ($40,000 - $35,500) * 1.03^2 = $4,500 * 1.03^2 @ 10%
    expect(rows[2].tax_breakdown.fed_ordinary_tax).toBeCloseTo(450 * 1.03 ** 2, 6);
    // t=3 (user dead, spouse 66): Single + $2,050 = $18,150 * 1.03^3 -> taxable ($40,000 - $18,150) * 1.03^3 = $21,850 * 1.03^3
    // Single 10% cap is $12,400 * 1.03^3 -> $12,400*0.10 + $9,450*0.12 = $2,374 * 1.03^3
    expect(rows[3].tax_breakdown.fed_ordinary_tax).toBeCloseTo(2374 * 1.03 ** 3, 6);
  });
});
