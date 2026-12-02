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
