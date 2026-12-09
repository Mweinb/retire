// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { flushSync } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatMoney, formatPercent } from '../../src/lib/app/format';
import { UiPrefs } from '../../src/lib/app/ui.svelte';
import { cardAccount, personLabels, supportsEmployerContrib, volatilityChoice } from '../../src/lib/plan/accountCard';
import { prepareEnterPlan } from '../../src/lib/plan/commit';
import { memoryStorage, PlanStore } from '../../src/lib/plan/store.svelte';
import type { Account, Plan } from '../../src/lib/plan/types';
import { fixtureIndex, loadPlanFixture } from '../fixtures';
import EnterHarness from './EnterHarness.svelte';

afterEach(cleanup);
window.scrollTo = () => {};

function setup(plan?: Plan) {
  const storage = memoryStorage();
  const store = new PlanStore(storage);
  if (plan) store.replace(plan);
  const stop = store.startAutosave();
  const ui = new UiPrefs(storage);
  render(EnterHarness, { store, ui, onNavigate: vi.fn() });
  return { store, ui, stop };
}

async function openAccounts() {
  await fireEvent.click(document.getElementById('assets-tab')!);
}

const cards = () => [...document.querySelectorAll<HTMLElement>('#accountsContainer .account-card-col')];
const q = <T extends Element = HTMLInputElement>(el: ParentNode, sel: string) => el.querySelector(sel) as T;

async function type(el: HTMLInputElement, value: string) {
  await fireEvent.focus(el);
  await fireEvent.input(el, { target: { value } });
  await fireEvent.blur(el);
}

const savedPlans = fixtureIndex().plans.map((p) => p.name).filter((n) => !n.startsWith('syn_'));

describe('Accounts tab with saved plans', () => {
  it.each(savedPlans)('shows every account of %s', async (name) => {
    const { plan } = loadPlanFixture<{ plan: Plan }>(name, 'imported');
    const { store, stop } = setup(structuredClone(plan));
    await openAccounts();
    const accounts = store.plan.accounts as Account[];
    expect(cards().length).toBe(accounts.length);
    const people = personLabels(store.plan);
    cards().forEach((card, i) => {
      const view = cardAccount(accounts[i], people, [], () => '');
      expect(q(card, '.account-name-input').value).toBe(view.name);
      expect(q<HTMLSelectElement>(card, '.acc-type-select').value).toBe(view.type);
      const owner = q<HTMLSelectElement>(card, '.acc-owner-select');
      if (store.plan.is_married) expect(owner.value).toBe(view.owner);
      else expect(owner).toBeNull();
      const [balance, contrib] = card.querySelectorAll<HTMLInputElement>('.currency-input');
      expect(balance.value).toBe(formatMoney(view.balance as number, true));
      expect(contrib.value).toBe(formatMoney(view.contrib_amount as number, true));
      // Contribution settings show only for a positive amount.
      const showEmp = (Number(view.contrib_amount) || 0) > 0;
      const showEr = supportsEmployerContrib(view.type) && (Number(view.employer_contrib_amount) || 0) > 0;
      if (showEmp) expect(q<HTMLSelectElement>(card, '[id$="-freq"]').value).toBe(view.contrib_freq);
      else expect(q(card, '[id$="-freq"]')).toBeNull();
      if (showEr) expect(q<HTMLSelectElement>(card, '.acc-employer-freq').value).toBe(view.employer_contrib_freq);
      else expect(q(card, '.acc-employer-freq')).toBeNull();
      if (showEmp || showEr) {
        expect(q(card, '.acc-contrib-adjust-inf-check').checked).toBe(!!view.contrib_adjust_inflation);
        expect(q<HTMLSelectElement>(card, '.acc-end-age-type').value).toBe(view.contrib_end_age_type);
        expect(q(card, '.acc-start-age-input').value).toBe(String(view.contrib_start_age));
      } else {
        expect(q(card, '.acc-contrib-adjust-inf-check')).toBeNull();
        expect(q(card, '.acc-end-age-type')).toBeNull();
        expect(q(card, '.acc-start-age-input')).toBeNull();
      }
      expect(q(card, '[id$="-mean"]').value).toBe(formatPercent(view.return_mean as number));
      expect(q<HTMLSelectElement>(card, '.acc-volatility-select').value).toBe(volatilityChoice(view.return_std));
      expect(!!card.querySelector('.acc-taxable-treatment-group')).toBe(view.type === 'taxable');
      expect(!!card.querySelector('.acc-hsa-medical-group')).toBe(view.type === 'hsa');
    });
    // Viewing the tab doesn't rewrite the plan.
    expect(store.plan.accounts).toEqual(plan.accounts);
    stop();
  });
});

describe('Accounts tab editing', () => {
  it('adds, edits and deletes accounts', async () => {
    const { store, stop } = setup();
    await openAccounts();
    const n = store.plan.accounts!.length;
    await fireEvent.click(document.getElementById('btnAddAccount')!);
    await fireEvent.click(document.getElementById('btnAddAccount')!);
    expect(cards().length).toBe(n + 2);
    const [a, b] = store.plan.accounts!.slice(n);
    expect(a.name).toBe('401(k)');
    expect(b.name).toBe('401(k) 2');

    const card = cards()[n];
    await type(card.querySelectorAll<HTMLInputElement>('.currency-input')[0], '$125,000');
    expect(store.plan.accounts![n].balance).toBe(125000);
    expect(card.querySelectorAll<HTMLInputElement>('.currency-input')[0].value).toBe('$125,000');

    await fireEvent.click(q(cards()[n], '.btnDeleteAccount'));
    expect(cards().length).toBe(n + 1);
    expect(store.plan.accounts![n].name).toBe('401(k) 2');
    stop();
  });

  it('shows the type-specific drawers and the cost-basis estimate', async () => {
    const { store, stop } = setup();
    await openAccounts();
    await fireEvent.click(document.getElementById('btnAddAccount')!);
    const i = store.plan.accounts!.length - 1;
    const card = () => cards()[i];
    await type(card().querySelectorAll<HTMLInputElement>('.currency-input')[0], '200000');
    expect(card().querySelector('.acc-taxable-treatment-group')).toBeNull();

    await fireEvent.change(q(card(), '.acc-type-select'), { target: { value: 'taxable' } });
    expect(store.plan.accounts![i].type).toBe('taxable');
    expect(q(card(), '.cost-basis-dollar-preview').textContent).toBe('Est. Basis: $140,000');
    await type(q(card(), '.acc-cost-basis-ratio'), '50');
    expect(store.plan.accounts![i].cost_basis_ratio).toBe(50);
    expect(q(card(), '.cost-basis-dollar-preview').textContent).toBe('Est. Basis: $100,000');
    await fireEvent.change(q(card(), '.acc-community-property'), { target: { value: 'true' } });
    expect(store.plan.accounts![i].is_community_property).toBe(true);

    await fireEvent.click(q(card(), '.btn-link'));
    const taxModal = document.getElementById('tier1TaxAssumptionsModal')!;
    expect(taxModal).not.toBeNull();

    // Drag from inside content to backdrop should not close
    const modalBody = taxModal.querySelector('.modal-body')!;
    await fireEvent.mouseDown(modalBody);
    await fireEvent.click(taxModal);
    expect(document.getElementById('tier1TaxAssumptionsModal')).not.toBeNull();

    // Got It button closes
    await fireEvent.click(screen.getByText('Got It'));
    expect(document.getElementById('tier1TaxAssumptionsModal')).toBeNull();

    // Reopen and test genuine backdrop click
    await fireEvent.click(q(card(), '.btn-link'));
    const reopenedModal = document.getElementById('tier1TaxAssumptionsModal')!;
    expect(reopenedModal).not.toBeNull();
    await fireEvent.mouseDown(reopenedModal);
    await fireEvent.click(reopenedModal);
    expect(document.getElementById('tier1TaxAssumptionsModal')).toBeNull();

    await fireEvent.change(q(card(), '.acc-type-select'), { target: { value: 'hsa' } });
    expect(card().querySelector('.acc-taxable-treatment-group')).toBeNull();
    expect(card().querySelector('.acc-hsa-medical-group')).not.toBeNull();
    stop();
  });

  it('moves the end-age choice with the owner and shows calendar years', async () => {
    const { store, stop } = setup();
    Object.assign(store.plan, { is_married: true, user_age: 55, spouse_age: 50, current_year: 2026, spouse_name: 'Sam' });
    flushSync();
    await openAccounts();
    await fireEvent.click(document.getElementById('btnAddAccount')!);
    const i = store.plan.accounts!.length - 1;
    const card = () => cards()[i];
    await type(q(card(), '[id$="-contrib"]'), '5000');
    expect(q(card(), '.age-helper-badge').textContent).toMatch(/Year 2026/);

    await fireEvent.change(q(card(), '.acc-owner-select'), { target: { value: 'spouse' } });
    expect(store.plan.accounts![i]).toMatchObject({ owner: 'spouse', contrib_end_age_type: 'spouse_retirement' });
    expect(q(card(), '.acc-start-age-label').textContent).toBe("Sam's Contribution Start Age");

    await fireEvent.change(q(card(), '.acc-end-age-type'), { target: { value: 'spouse_specified' } });
    const spec = q(card(), '.acc-end-age-spec');
    await type(spec, '62');
    expect(store.plan.accounts![i].contrib_end_age_specified).toBe(62);
    expect(card().querySelectorAll('.age-helper-badge')[1].textContent).toMatch(/Year 2038/);
    stop();
  });

  it('picks volatility presets and custom values', async () => {
    const { store, stop } = setup();
    await openAccounts();
    await fireEvent.click(document.getElementById('btnAddAccount')!);
    const i = store.plan.accounts!.length - 1;
    const card = () => cards()[i];
    const vol = () => q<HTMLSelectElement>(card(), '.acc-volatility-select');
    expect(vol().value).toBe('moderate');
    expect(vol().getAttribute('title')).toContain('Historical market analysis supports an annualized standard deviation');
    const popoverIcon = card().querySelector('.help-popover');
    expect(popoverIcon).not.toBeNull();
    expect(popoverIcon?.getAttribute('aria-label')).toBe('Volatility (Standard Deviation)');
    await fireEvent.mouseEnter(popoverIcon!);
    expect(card().querySelector('.help-popover-box')?.textContent).toContain('Historical market analysis supports an annualized standard deviation');
    expect(card().querySelector('.acc-return-std')).toBeNull();
    await fireEvent.change(vol(), { target: { value: 'high' } });
    expect(store.plan.accounts![i].return_std).toBe(16);
    await fireEvent.change(vol(), { target: { value: 'custom' } });
    const customInput = q<HTMLInputElement>(card(), '.acc-return-std');
    expect(customInput.getAttribute('title')).toContain('Historical market analysis supports an annualized standard deviation');
    await type(customInput, '12.5');
    expect(store.plan.accounts![i].return_std).toBe(12.5);
    expect(vol().value).toBe('custom');
    stop();
  });

  it('flags duplicate names on the cards and at the top of the page', async () => {
    const { stop } = setup();
    await openAccounts();
    await fireEvent.click(document.getElementById('btnAddAccount')!);
    await fireEvent.click(document.getElementById('btnAddAccount')!);
    const [x, y] = cards().slice(-2);
    expect(document.getElementById('accountsDuplicateNotice')).toBeNull();
    await type(q(y, '.account-name-input'), '401(K)');
    expect(q(x, '.account-name-input').classList.contains('is-invalid')).toBe(true);
    expect(q(y, '.account-name-input').classList.contains('is-invalid')).toBe(true);
    expect(document.getElementById('accountsDuplicateNotice')!.textContent).toMatch(/"401\(k\)"/);
    expect(document.getElementById('globalDuplicateNotice')).not.toBeNull();
    await type(q(y, '.account-name-input'), 'Rollover IRA');
    expect(document.getElementById('globalDuplicateNotice')).toBeNull();
    stop();
  });

  it('marks advanced-only fields for simple mode', async () => {
    const { stop } = setup();
    await openAccounts();
    await fireEvent.click(document.getElementById('btnAddAccount')!);
    await fireEvent.click(document.getElementById('mode_simple')!);
    expect(document.getElementById('enterDataForm')!.classList.contains('planner-simple-mode')).toBe(true);
    expect(q(cards()[0], '.acc-volatility-select').closest('.advanced-only-field')).not.toBeNull();
    stop();
  });

  it('sets spouse end ages aside when unmarried and restores them', async () => {
    const { store, stop } = setup();
    Object.assign(store.plan, { is_married: true });
    store.plan.accounts = [{ id: 's1', name: 'Spouse IRA', owner: 'spouse', contrib_end_age_type: 'spouse_retirement' }];
    flushSync();
    await fireEvent.click(document.getElementById('is_married')!);
    expect(store.plan.accounts[0].contrib_end_age_type).toBe('retirement');
    expect(store.plan.filing_status).toBe('single');
    await fireEvent.click(document.getElementById('is_married')!);
    expect(store.plan.accounts[0].contrib_end_age_type).toBe('spouse_retirement');
    expect([...document.querySelectorAll('#filing_status option')].map((o) => (o as HTMLOptionElement).value)).toEqual(['joint', 'hoh']);
    stop();
  });

  it('explains one-time contribution timing when one-time frequency is selected', async () => {
    const { store, stop } = setup();
    await openAccounts();
    await fireEvent.click(document.getElementById('btnAddAccount')!);
    const i = store.plan.accounts!.length - 1;
    const card = () => cards()[i];
    await type(q(card(), '[id$="-contrib"]'), '5000');
    expect(card().textContent).not.toContain('One-time contributions occur at Contribution Start Age');

    await fireEvent.change(q(card(), 'select[id$="-freq"]'), { target: { value: 'one-time' } });
    expect(card().textContent).toContain('One-time contributions occur at Contribution Start Age (or at First Death if selected).');
    stop();
  });

  it('hides contribution settings while the amounts are zero and shows them for a positive amount', async () => {
    const { store, stop } = setup();
    await openAccounts();
    await fireEvent.click(document.getElementById('btnAddAccount')!);
    const i = store.plan.accounts!.length - 1;
    const card = () => cards()[i];
    const empAmt = () => q(card(), '[id$="-contrib"]');
    const erAmt = () => q(card(), '.acc-employer-contrib');
    const shown = (sel: string) => !!card().querySelector(sel);
    const settings = ['.acc-start-age-input', '.acc-end-age-type', '.acc-contrib-adjust-inf-check'];

    // A new 401(k) has no contributions: only the amount boxes show.
    expect(empAmt()).not.toBeNull();
    expect(erAmt()).not.toBeNull();
    expect(shown('select[id$="-freq"]')).toBe(false);
    expect(shown('.acc-employer-freq')).toBe(false);
    for (const sel of settings) expect(shown(sel)).toBe(false);

    // A positive employee amount shows its frequency and the shared settings.
    await type(empAmt(), '6000');
    expect(shown('select[id$="-freq"]')).toBe(true);
    expect(shown('.acc-employer-freq')).toBe(false);
    for (const sel of settings) expect(shown(sel)).toBe(true);
    await fireEvent.change(q(card(), 'select[id$="-freq"]'), { target: { value: 'monthly' } });
    await fireEvent.change(q(card(), '.acc-end-age-type'), { target: { value: 'user_specified' } });
    await type(q(card(), '.acc-start-age-input'), '40');

    // Clearing the field to retype keeps everything in place until the field loses focus.
    await fireEvent.focus(empAmt());
    await fireEvent.input(empAmt(), { target: { value: '' } });
    expect(store.plan.accounts![i].contrib_amount).toBe(0);
    expect(shown('select[id$="-freq"]')).toBe(true);
    for (const sel of settings) expect(shown(sel)).toBe(true);
    await fireEvent.blur(empAmt());
    expect(shown('select[id$="-freq"]')).toBe(false);
    for (const sel of settings) expect(shown(sel)).toBe(false);

    // The hidden values are kept and come back with a positive amount.
    expect(store.plan.accounts![i]).toMatchObject({ contrib_freq: 'monthly', contrib_end_age_type: 'user_specified', contrib_start_age: 40 });
    await type(empAmt(), '100');
    expect(q<HTMLSelectElement>(card(), 'select[id$="-freq"]').value).toBe('monthly');
    expect(q<HTMLSelectElement>(card(), '.acc-end-age-type').value).toBe('user_specified');
    expect(q(card(), '.acc-start-age-input').value).toBe('40');
    stop();
  });

  it('shows the employer settings only for a positive employer amount', async () => {
    const { store, stop } = setup();
    await openAccounts();
    await fireEvent.click(document.getElementById('btnAddAccount')!);
    const i = store.plan.accounts!.length - 1;
    const card = () => cards()[i];
    const shown = (sel: string) => !!card().querySelector(sel);
    await fireEvent.change(q(card(), '.acc-type-select'), { target: { value: 'roth' } });
    expect(shown('.acc-employer-freq')).toBe(false);
    expect(shown('.acc-employer-is-roth')).toBe(false);
    expect(shown('.acc-start-age-input')).toBe(false);

    // Employer-only contributions show the employer settings and the shared ones, not the employee frequency.
    await type(q(card(), '.acc-employer-contrib'), '3000');
    expect(shown('.acc-employer-freq')).toBe(true);
    expect(shown('.acc-employer-is-roth')).toBe(true);
    expect(shown('.acc-start-age-input')).toBe(true);
    expect(shown('select[id$="-freq"]')).toBe(false);

    // A one-time frequency explains its timing only while that stream is shown.
    await fireEvent.change(q(card(), '.acc-employer-freq'), { target: { value: 'one-time' } });
    expect(card().textContent).toContain('One-time contributions occur at Contribution Start Age');
    await type(q(card(), '[id$="-contrib"]'), '6000');
    await type(q(card(), '.acc-employer-contrib'), '0');
    expect(shown('.acc-employer-freq')).toBe(false);
    expect(shown('.acc-employer-is-roth')).toBe(false);
    expect(shown('.acc-start-age-input')).toBe(true);
    expect(card().textContent).not.toContain('One-time contributions occur at Contribution Start Age');
    expect(store.plan.accounts![i].employer_contrib_freq).toBe('one-time');
    stop();
  });

  it('renders inherited IRA fields with updated labels and popovers', async () => {
    const { store, stop } = setup();
    store.plan.accounts = [
      {
        id: 'inh_1',
        name: 'Inherited Traditional IRA',
        type: 'inherited_pretax',
        owner: 'user',
        balance: 100000,
        death_year: 2024,
        inherited_rule: 'ten_year',
        decedent_passed_rbd: false,
        distribution_strategy: 'rmd_only',
      },
    ];
    flushSync();
    await openAccounts();
    const card = cards()[0];
    expect(card.textContent).toContain('Contributions are legally prohibited to inherited accounts.');
    expect(card.textContent).toContain("Beneficiary's RMD Rule");
    expect(card.textContent).toContain('Did the Decedent Reach their Required Beginning Date (RBD)?');
    expect(card.textContent).toContain('10-Year Distribution Strategy');
    stop();
  });

  it('shows the surviving-spouse fields only when the decedent died before the RBD', async () => {
    const { store, stop } = setup();
    store.plan.accounts = [
      {
        id: 'inh_1',
        name: 'Inherited Traditional IRA',
        type: 'inherited_pretax',
        owner: 'user',
        balance: 100000,
        death_year: 2024,
        inherited_rule: 'spouse',
        decedent_passed_rbd: false,
      },
    ];
    flushSync();
    await openAccounts();
    const card = cards()[0];
    expect(card.textContent).toContain("Decedent's Birth Year");
    expect(card.textContent).toContain('Uniform Lifetime (election)');
    expect(card.textContent).not.toContain('10-Year Distribution Strategy');
    store.plan.accounts[0].decedent_passed_rbd = true;
    flushSync();
    expect(cards()[0].textContent).not.toContain("Decedent's Birth Year");
    stop();
  });

  it('separates IRA options, displays employee/employer contributions, and toggles Roth employer match', async () => {
    const { store, stop } = setup({
      is_married: false,
      user_name: 'Alex',
      user_age: 40,
      user_retirement_age: 65,
      user_age_death: 90,
      current_year: 2026,
      inflation_rate: 2.5,
      accounts: [
        {
          id: 'acc_1',
          name: 'Work Plan',
          type: 'roth',
          owner: 'user',
          balance: 50000,
          contrib_amount: 10000,
          contrib_freq: 'annual',
          employer_contrib_amount: 3000,
          employer_contrib_freq: 'monthly',
          employer_contrib_is_roth: false,
          contrib_start_age: 40,
          contrib_end_age_type: 'retirement',
          contrib_adjust_inflation: true,
        },
        {
          id: 'acc_2',
          name: 'HSA',
          type: 'hsa',
          owner: 'user',
          balance: 8000,
        },
      ],
    });
    await openAccounts();

    const rothCard = cards()[0];
    const typeSelect = q<HTMLSelectElement>(rothCard, '.acc-type-select');
    const optionValues = [...typeSelect.options].map((o) => [o.value, o.textContent?.trim()]);
    expect(optionValues).toEqual([
      ['pretax', 'Pre-Tax (401k / 403b / SIMPLE IRA)'],
      ['pretax_ira', 'Pre-Tax (Traditional) IRA'],
      ['roth', 'Roth (Roth 401k / Roth 403b / Roth SIMPLE IRA)'],
      ['roth_ira', 'Roth IRA'],
      ['taxable', 'Taxable (Brokerage / Savings)'],
      ['hsa', 'Health Savings Account (HSA)'],
      ['inherited_pretax', 'Inherited Pre-Tax (Traditional / 401k / 403b / SIMPLE IRA)'],
      ['inherited_roth', 'Inherited Roth (Roth IRA / Roth 401k / Roth 403b / Roth SIMPLE IRA)'],
    ]);

    expect(rothCard.textContent).toContain('Future Employee Contributions');
    expect(rothCard.textContent).toContain('Future Employer Contributions');
    expect(q(rothCard, '.acc-employer-contrib')).not.toBeNull();
    expect(q<HTMLSelectElement>(rothCard, '.acc-employer-freq').value).toBe('monthly');
    const rothToggle = q<HTMLInputElement>(rothCard, '.acc-employer-is-roth');
    expect(rothToggle).not.toBeNull();
    expect(rothToggle.checked).toBe(false);

    await fireEvent.click(rothToggle);
    expect(store.plan.accounts![0].employer_contrib_is_roth).toBe(true);

    const hsaCard = cards()[1];
    expect(hsaCard.textContent).toContain('Future Employee Contributions');
    expect(q(hsaCard, '.acc-employer-contrib')).not.toBeNull();
    expect(q(hsaCard, '.acc-employer-is-roth')).toBeNull();

    // Switching Workplace Roth to Roth IRA hides and clears employer contribution fields
    await fireEvent.change(q<HTMLSelectElement>(cards()[0], '.acc-type-select'), { target: { value: 'roth_ira' } });
    const updatedIra = cards()[0];
    expect(updatedIra.textContent).toContain('Future Contributions');
    expect(updatedIra.textContent).not.toContain('Future Employee Contributions');
    expect(q(updatedIra, '.acc-employer-contrib')).toBeNull();
    expect(q(updatedIra, '.acc-employer-is-roth')).toBeNull();
    expect(prepareEnterPlan(store.plan)).toEqual([]);
    expect(store.plan.accounts![0].employer_contrib_amount).toBe(0);
    expect(store.plan.accounts![0].employer_contrib_is_roth).toBe(false);
    stop();
  });

  it('orders Type/Owner above Name, auto-updates untouched defaults without collisions, and preserves custom names', async () => {
    const { store, stop } = setup();
    Object.assign(store.plan, {
      is_married: true,
      user_name: 'Pat',
      spouse_name: 'Sam',
      balance_sheet: {
        periods: ['2026-01-15'],
        current_period: '2026-01-15',
        categories: {
          emergency: { accounts: [{ id: 'emg_1', name: "Sam's HSA", include_in_retirement: false, values: { '2026-01-15': 5000 } }] },
        },
      },
    });
    flushSync();
    await openAccounts();

    await fireEvent.click(document.getElementById('btnAddAccount')!);
    await fireEvent.click(document.getElementById('btnAddAccount')!);
    const [card0, card1] = cards().slice(-2);

    // Type & Owner controls appear before Account Name in the card DOM
    const inputs0 = [...card0.querySelectorAll('select, input')];
    expect(inputs0.indexOf(q(card0, '.acc-type-select'))).toBeLessThan(inputs0.indexOf(q(card0, '.account-name-input')));
    expect(inputs0.indexOf(q(card0, '.acc-owner-select'))).toBeLessThan(inputs0.indexOf(q(card0, '.account-name-input')));

    expect(store.plan.accounts![0].name).toBe("Pat's 401(k)");
    expect(store.plan.accounts![1].name).toBe("Pat's 401(k) 2");

    // Change card 1 to Roth, then Spouse, then HSA (colliding with Balance Sheet Emergency account "Sam's HSA")
    await fireEvent.change(q(card1, '.acc-type-select'), { target: { value: 'roth' } });
    expect(store.plan.accounts![1].name).toBe("Pat's Roth 401(k)");
    await fireEvent.change(q(card1, '.acc-owner-select'), { target: { value: 'spouse' } });
    expect(store.plan.accounts![1].name).toBe("Sam's Roth 401(k)");
    await fireEvent.change(q(card1, '.acc-type-select'), { target: { value: 'hsa' } });
    expect(store.plan.accounts![1].name).toBe("Sam's HSA 2");

    // Change card 0 (earlier in list) to Roth, then Spouse -> avoids collision with a custom card 1 or vice versa
    await fireEvent.change(q(card0, '.acc-type-select'), { target: { value: 'taxable' } });
    expect(store.plan.accounts![0].name).toBe('Joint Taxable Brokerage');

    // Customizing a card name stops auto-updating
    await type(q(card0, '.account-name-input'), 'Vanguard Joint');
    await fireEvent.change(q(card0, '.acc-owner-select'), { target: { value: 'spouse' } });
    await fireEvent.change(q(card0, '.acc-type-select'), { target: { value: 'roth_ira' } });
    expect(store.plan.accounts![0].name).toBe('Vanguard Joint');

    // Changing Demographics updates untouched card 1 ("Sam's HSA 2") and keeps custom card 0
    await fireEvent.click(document.getElementById('demographics-tab')!);
    await type(document.getElementById('spouse_name') as HTMLInputElement, 'Taylor');
    expect(store.plan.accounts![1].name).toBe("Taylor's HSA");
    expect(store.plan.accounts![0].name).toBe('Vanguard Joint');
    stop();
  });
});
