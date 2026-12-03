// The Monte Carlo kernel run at constant mean returns must reproduce the deterministic
// projection year by year. This exposed the tot_div bug in njit_simulate_path and the
// other-tax inflation mismatch in prepare_numba_inputs (both fixed).
import { describe, expect, it } from 'vitest';
import { meanReturns, runDeterministic } from '../src/lib/engine/deterministic';
import { extractSimInputs, prepareNumbaInputs } from '../src/lib/engine/inputs';
import { kernelParams, simulatePath } from '../src/lib/engine/montecarlo';
import { fixtureIndex, loadPlanFixture } from './fixtures';

function maxRelDiff(name: string): number {
  const { plan } = loadPlanFixture(name, 'imported');
  const inputs = extractSimInputs(plan);
  const years = inputs.total_years;
  const m = meanReturns(inputs);
  const s = (v: number) => new Float64Array(years).fill(v);
  const traj = new Float64Array(years + 1);
  simulatePath(kernelParams(inputs, prepareNumbaInputs(inputs)), {
    preUser: s(m.pretax), preSpouse: s(m.pretaxSpouse), roth: s(m.roth),
    taxable: s(m.taxable), hsaUser: s(m.hsa), hsaSpouse: s(m.hsaSpouse),
  }, traj);
  let worst = 0;
  for (const r of runDeterministic(plan)) {
    const e = r.ending_assets.total;
    worst = Math.max(worst, Math.abs(e - traj[r.year_index + 1]) / Math.max(1, Math.abs(e)));
  }
  return worst;
}

describe('MC kernel at mean returns == deterministic projection', () => {
  for (const { name } of fixtureIndex().plans) {
    it(name, () => {
      expect(maxRelDiff(name)).toBeLessThan(1e-12);
    });
  }

  it('matches deterministic projection across age-65+ threshold, inflation, and first death', () => {
    const plan = {
      current_year: 2026,
      user_age: 63,
      user_retirement_age: 63,
      user_age_death: 66,
      is_married: true,
      spouse_age: 64,
      spouse_retirement_age: 64,
      spouse_age_death: 69,
      filing_status: 'joint',
      desired_spending: 50000,
      survivor_spending: 40000,
      adjust_spending_inflation: true,
      inflation_rate: 3.0,
      state_tax_rate: 4.0,
      state_ss_exempt: true,
      pretax_assets: { present_balance: 300000, return_mean: 5, return_std: 0 },
      spouse_pretax_assets: { present_balance: 200000, return_mean: 5, return_std: 0 },
      roth_assets: { present_balance: 100000, return_mean: 5, return_std: 0 },
      taxable_assets: { present_balance: 200000, return_mean: 5, return_std: 0, dividend_yield: 2, qualified_dividend_pct: 85, capital_gains_dist_rate: 0.5, cost_basis_ratio: 70 },
      hsa_assets: { present_balance: 0, return_mean: 5, return_std: 0 },
      spouse_hsa_assets: { present_balance: 0, return_mean: 5, return_std: 0 },
      income_sources: [],
      additional_spending: [],
      other_taxes: [],
    };
    const inputs = extractSimInputs(plan);
    const years = inputs.total_years;
    const m = meanReturns(inputs);
    const s = (v: number) => new Float64Array(years).fill(v);
    const traj = new Float64Array(years + 1);
    simulatePath(kernelParams(inputs, prepareNumbaInputs(inputs)), {
      preUser: s(m.pretax), preSpouse: s(m.pretaxSpouse), roth: s(m.roth),
      taxable: s(m.taxable), hsaUser: s(m.hsa), hsaSpouse: s(m.hsaSpouse),
    }, traj);
    let worst = 0;
    for (const r of runDeterministic(plan)) {
      const e = r.ending_assets.total;
      worst = Math.max(worst, Math.abs(e - traj[r.year_index + 1]) / Math.max(1, Math.abs(e)));
    }
    expect(worst).toBeLessThan(1e-12);
  });
});
