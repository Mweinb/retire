import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LTCG_RATES_ARR, TAX_RATES_ARR, THRESHOLDS_BY_STATUS } from '../src/lib/engine/constants';
import {
  calculatePreferentialTax,
  calculateTax,
  calculateTaxableSs,
  getStandardDeduction,
  njitCalcFedTaxDual,
  njitCalculateTaxableSs,
  njitRmdTaxWithdraw,
  njitSpousalRollover,
  RTW,
  RTW_LEN,
} from '../src/lib/engine/tax';
import { deepClose, FIXTURES_DIR, loadFixture, UPDATING } from './fixtures';

describe('tax helper grid', () => {
  const cases = loadFixture<any[]>('functions', 'tax.json');
  it(`matches ${cases.length} cases`, () => {
    let changed = false;
    for (const c of cases) {
      const [ord, ltcg] = THRESHOLDS_BY_STATUS[c.status];
      let got: unknown;
      switch (c.fn) {
        case 'calculate_tax': got = calculateTax(c.args[0], ord, TAX_RATES_ARR); break;
        case 'calculate_preferential_tax': got = calculatePreferentialTax(c.args[0], c.args[1], ltcg, LTCG_RATES_ARR); break;
        case 'njit_calc_fed_tax_dual':
          got = njitCalcFedTaxDual(c.args[0], c.args[1], c.args[2], ord, TAX_RATES_ARR, ltcg, LTCG_RATES_ARR);
          break;
        case 'calculate_taxable_ss': got = calculateTaxableSs(c.args[0], c.args[1], c.status); break;
        case 'njit_calculate_taxable_ss': got = njitCalculateTaxableSs(c.args[0], c.args[1], c.args[2]); break;
        default: throw new Error(`unknown fn ${c.fn}`);
      }
      if (UPDATING) {
        c.out = got;
        changed = true;
      } else {
        expect(deepClose(got, c.out), `${c.fn} ${c.status} ${JSON.stringify(c.args)}`).toBeNull();
      }
    }
    if (UPDATING && changed) {
      writeFileSync(join(FIXTURES_DIR, 'functions', 'tax.json'), JSON.stringify(cases) + '\n');
    }
  });
});

describe('njit_rmd_tax_withdraw', () => {
  const cases = loadFixture<any[]>('functions', 'rmd_tax_withdraw.json');
  it(`matches ${cases.length} random cases`, () => {
    const out = new Float64Array(RTW_LEN);
    let changed = false;
    cases.forEach((c, i) => {
      const a = c.args;
      const got = njitRmdTaxWithdraw(
        a[0], a[1], a[2], a[3], a[4], a[5], a[6], a[7], a[8], a[9], a[10], a[11], a[12], a[13], a[14], a[15],
        a[16], a[17], a[18], a[19], a[20], a[21], a[22], a[23], a[24], a[25], a[26], a[27], a[28], a[29], a[30], out,
      );
      if (UPDATING) {
        c.out = Array.from(got.subarray(0, c.out.length));
        changed = true;
      } else {
        expect(deepClose(got.subarray(0, c.out.length), c.out), `case ${i}`).toBeNull();
      }
    });
    if (UPDATING && changed) {
      writeFileSync(join(FIXTURES_DIR, 'functions', 'rmd_tax_withdraw.json'), JSON.stringify(cases) + '\n');
    }
  });
});

describe('njit_spousal_rollover', () => {
  const cases = loadFixture<any[]>('functions', 'spousal_rollover.json');
  it(`matches ${cases.length} random cases`, () => {
    for (const c of cases) {
      const a = c.args;
      const got = njitSpousalRollover(a[0], a[1], a[2], a[3], a[4], a[5], a[6], a[7], a[8], a[9], a[10], a[11], a[12], a[13]);
      expect(deepClose(got, c.out)).toBeNull();
    }
  });
});

describe('taxable deficit liquidation recalculates taxable Social Security (Item 1A)', () => {
  it('captures additional ordinary tax from Social Security pushed into taxable income by capital gains', () => {
    // Single retiree, age 68, receiving $30k SS and $15k taxable pension
    const userAge = 68;
    const ssBenefits = 30000;
    const taxableIncome = 15000;
    const spendingTarget = 55000; // triggers deficit funded by taxable account
    const taxableMid = 100000;
    const taxableBasisMid = 0; // 100% gain ratio
    const filingStatusSingle = 0;
    const infFactor = 1.0;

    const r = njitRmdTaxWithdraw(
      userAge, userAge, true, false, false,
      0, 0, 0, 0, // pretax
      0, taxableMid, 0, 0, // roth, taxable, hsa
      75, 75,
      filingStatusSingle, infFactor,
      spendingTarget, taxableIncome, ssBenefits, 0,
      0, 0, 1, // no other taxes, 0% state tax, state exempt
      1, 1, // hsa medical
      taxableBasisMid, 0, 0, 0, 0,
    );

    // Initial base taxable SS is $2,500 ($17,500 ord income, $0 taxable ord under the $18,150 age-65+ std deduction).
    // The deficit liquidation realizes >$10k capital gains, pushing provisional income higher.
    // Higher taxable SS pushes ordinary income above the $18,150 deduction, producing positive federal ordinary tax.
    expect(r[20]).toBeGreaterThan(10000); // realized capital gains
    expect(r[21]).toBeGreaterThan(140); // finalFedOrdTax reflects higher taxable SS
  });
});

describe('Rev. Proc. 2025-32 LTCG and HOH thresholds', () => {
  it('applies the six updated 2026 LTCG thresholds across single, joint, and hoh', () => {
    const [, singleLtcg] = THRESHOLDS_BY_STATUS.single;
    expect(calculatePreferentialTax(40000, 10000, singleLtcg, LTCG_RATES_ARR)).toBeCloseTo(82.5, 9); // 9450 @ 0%, 550 @ 15%
    expect(calculatePreferentialTax(540000, 10000, singleLtcg, LTCG_RATES_ARR)).toBeCloseTo(1725, 9); // 5500 @ 15%, 4500 @ 20%

    const [, jointLtcg] = THRESHOLDS_BY_STATUS.joint;
    expect(calculatePreferentialTax(90000, 10000, jointLtcg, LTCG_RATES_ARR)).toBeCloseTo(165, 9); // 8900 @ 0%, 1100 @ 15%
    expect(calculatePreferentialTax(610000, 10000, jointLtcg, LTCG_RATES_ARR)).toBeCloseTo(1815, 9); // 3700 @ 15%, 6300 @ 20%

    const [, hohLtcg] = THRESHOLDS_BY_STATUS.hoh;
    expect(calculatePreferentialTax(60000, 10000, hohLtcg, LTCG_RATES_ARR)).toBeCloseTo(570, 9); // 6200 @ 0%, 3800 @ 15%
    expect(calculatePreferentialTax(575000, 10000, hohLtcg, LTCG_RATES_ARR)).toBeCloseTo(1770, 9); // 4600 @ 15%, 5400 @ 20%
  });

  it('applies the updated 2026 HOH 24%/32% ($201,750) and 32%/35% ($256,200) cutoffs', () => {
    const [hohOrd] = THRESHOLDS_BY_STATUS.hoh;
    expect(calculateTax(201750, hohOrd, TAX_RATES_ARR)).toBeCloseTo(39207, 9);
    expect(calculateTax(201775, hohOrd, TAX_RATES_ARR)).toBeCloseTo(39215, 9); // 25 in 32% bracket (was 24%)
    expect(calculateTax(256200, hohOrd, TAX_RATES_ARR)).toBeCloseTo(56631, 9);
    expect(calculateTax(256225, hohOrd, TAX_RATES_ARR)).toBeCloseTo(56639.75, 9); // 25 in 35% bracket (was 32%)
  });
});

describe('age-65+ additional standard deduction', () => {
  it('computes 2026 standard deductions across statuses, ages, married HOH, and post-death survivors', () => {
    // Single (code 0)
    expect(getStandardDeduction(0, 64, 64, true, false, false)).toBe(16100);
    expect(getStandardDeduction(0, 65, 65, true, false, false)).toBe(18150);

    // Head of Household (code 2): unmarried and married-treated-as-unmarried both get one $2,050 addition for primary filer only
    expect(getStandardDeduction(2, 64, 64, true, false, false)).toBe(24150);
    expect(getStandardDeduction(2, 65, 65, true, false, false)).toBe(26200);
    expect(getStandardDeduction(2, 64, 70, true, true, true)).toBe(24150);
    expect(getStandardDeduction(2, 65, 70, true, true, true)).toBe(26200);

    // Married Filing Jointly (code 1): $1,650 per living spouse 65+
    expect(getStandardDeduction(1, 64, 64, true, true, true)).toBe(32200);
    expect(getStandardDeduction(1, 65, 64, true, true, true)).toBe(33850);
    expect(getStandardDeduction(1, 64, 65, true, true, true)).toBe(33850);
    expect(getStandardDeduction(1, 65, 65, true, true, true)).toBe(35500);
    // Unmarried with joint code must not double-count spouseAgeT
    expect(getStandardDeduction(1, 65, 65, true, false, false)).toBe(33850);

    // Post-first-death survivor downgraded to Single (code 0): only living survivor's age governs
    expect(getStandardDeduction(0, 72, 64, false, true, true)).toBe(16100);
    expect(getStandardDeduction(0, 72, 65, false, true, true)).toBe(18150);
    expect(getStandardDeduction(0, 64, 72, true, false, true)).toBe(16100);
    expect(getStandardDeduction(0, 65, 72, true, false, true)).toBe(18150);
  });

  it('applies and inflates the age-65+ deduction in njitRmdTaxWithdraw', () => {
    const run = (
      userAgeT: number, spouseAgeT: number, userAlive: boolean, spouseAlive: boolean, isMarried: boolean,
      filingStatusCode: number, infFactor: number, taxableInc: number, divQual = 0,
    ) => njitRmdTaxWithdraw(
      userAgeT, spouseAgeT, userAlive, spouseAlive, isMarried,
      0, 0, 0, 0,
      0, 0, 0, 0,
      75, 75,
      filingStatusCode, infFactor,
      0, taxableInc, 0, 0,
      0, 0, 1,
      1, 1,
      0, 0, 0, divQual, 0,
    );

    // Single 64 vs 65 on $28,150 ordinary income (10% bracket)
    expect(run(64, 64, true, false, false, 0, 1.0, 28150)[RTW.fedOrdTax]).toBeCloseTo(1205, 9);
    expect(run(65, 65, true, false, false, 0, 1.0, 28150)[RTW.fedOrdTax]).toBeCloseTo(1000, 9);

    // Inflation adjustment: at infFactor = 1.5, $18,150 scales to $27,225; $42,225 - $27,225 = $15,000 (< $18,600 10% cap)
    expect(run(65, 65, true, false, false, 0, 1.5, 42225)[RTW.fedOrdTax]).toBeCloseTo(1500, 9);

    // Joint (64/64 -> 65/64 -> 65/65) on $50,000 ordinary income
    expect(run(64, 64, true, true, true, 1, 1.0, 50000)[RTW.fedOrdTax]).toBeCloseTo(1780, 9);
    expect(run(65, 64, true, true, true, 1, 1.0, 50000)[RTW.fedOrdTax]).toBeCloseTo(1615, 9);
    expect(run(65, 65, true, true, true, 1, 1.0, 50000)[RTW.fedOrdTax]).toBeCloseTo(1450, 9);

    // Unused senior deduction spills over against qualified dividends / LTCG
    expect(run(64, 64, true, false, false, 0, 1.0, 0, 69450)[RTW.fedPrefTax]).toBeCloseTo(585, 9);
    expect(run(65, 65, true, false, false, 0, 1.0, 0, 69450)[RTW.fedPrefTax]).toBeCloseTo(277.5, 9);

    // Surviving spouse after user dies: uses spouse's age, not deceased user's age (72)
    expect(run(72, 62, false, true, true, 0, 1.0, 20000)[RTW.fedOrdTax]).toBeCloseTo(390, 9);
    expect(run(72, 66, false, true, true, 0, 1.0, 20000)[RTW.fedOrdTax]).toBeCloseTo(185, 9);
  });
});
