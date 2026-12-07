<!-- The "?" explanations in the projection tables' headers (results.html
     #portfolioWithdrawalsModal and #taxesPenaltiesModal). -->
<script lang="ts">
  import Modal from '../shared/Modal.svelte';

  interface Props {
    taxesOpen: boolean;
    withdrawalsOpen: boolean;
    dollarModeOpen?: boolean;
    /** Start age for retirement spending, named in the taxes explanation. */
    startAge: number | null | undefined;
  }
  let { taxesOpen = $bindable(), withdrawalsOpen = $bindable(), dollarModeOpen = $bindable(false), startAge }: Props = $props();
</script>

<Modal bind:open={withdrawalsOpen} id="portfolioWithdrawalsModal" size="lg">
  {#snippet title()}<i class="fa-solid fa-circle-info me-2"></i>Understanding Portfolio Withdrawals{/snippet}
  <p class="mb-3 text-secondary">
    In standard retirement years, portfolio withdrawals are calculated on an <strong>as-needed basis</strong> to bridge the net cash deficit between your outflows and non-portfolio income:
  </p>
  <div class="p-3 bg-light rounded border text-center mb-4">
    <span class="fs-6 fw-semibold text-dark">Portfolio Withdrawals = Regular Spending + Additional Spending + Taxes & Penalties − Income Sources</span>
  </div>

  <h6 class="fw-bold text-dark border-bottom pb-2 mb-3">Why Withdrawals May Differ in Later Years</h6>

  <div class="card mb-3 border-primary-subtle bg-light">
    <div class="card-body py-3">
      <div class="d-flex align-items-center gap-2 mb-2">
        <span class="badge bg-primary">Alternative 1</span>
        <strong class="text-dark">Required Distributions or Income Exceed Spending Needs</strong>
      </div>
      <p class="small text-secondary mb-2">
        Starting at RMD age (age 73 or 75 under SECURE 2.0), the IRS requires annual distributions from Pre-Tax accounts; Inherited IRAs may also require annual or 10-year distributions.
      </p>
      <ul class="small text-secondary ps-3 mb-0">
        <li>When the mandatory RMD is <strong>greater</strong> than your net spending deficit, the full RMD must still be withdrawn to satisfy IRS rules.</li>
        <li><strong>Where the surplus goes:</strong> Whenever mandatory distributions or non-portfolio income exceed spending and taxes, the surplus is automatically <strong>reinvested into your Taxable Assets</strong> (visible on the <em>Deterministic Projection</em> tab).</li>
        <li>In these years: <span class="fw-bold text-primary">Portfolio Withdrawals &gt; (Spending + Taxes − Income Sources)</span>.</li>
      </ul>
    </div>
  </div>

  <div class="card border-danger-subtle bg-light">
    <div class="card-body py-3">
      <div class="d-flex align-items-center gap-2 mb-2">
        <span class="badge bg-danger">Alternative 2</span>
        <strong class="text-dark">Portfolio Depletion (Assets Exhausted)</strong>
      </div>
      <p class="small text-secondary mb-2">
        If portfolio assets across all accounts (Taxable, Pre-Tax, Roth, and HSA) reach $0 in later years, the portfolio can no longer provide funds to cover your target spending.
      </p>
      <ul class="small text-secondary ps-3 mb-0">
        <li>Withdrawals drop to the remaining portfolio balance (or $0), leaving an unfulfilled cash flow shortfall.</li>
        <li>In these years: <span class="fw-bold text-danger">Portfolio Withdrawals &lt; (Spending + Taxes − Income Sources)</span>.</li>
      </ul>
    </div>
  </div>
  {#snippet footer()}<button type="button" class="btn btn-secondary btn-sm" onclick={() => (withdrawalsOpen = false)}>Close</button>{/snippet}
</Modal>

<Modal bind:open={taxesOpen} id="taxesPenaltiesModal" size="lg">
  {#snippet title()}<i class="fa-solid fa-circle-info me-2"></i>Taxes &amp; Penalties in Retirement Projections{/snippet}
  <p class="mb-3 text-secondary">
    In the projection tables, <strong>Taxes &amp; Penalties</strong> are displayed only for years <strong>on and after your Start Age for Retirement Spending</strong> (Age {startAge || 'Retirement'}):
  </p>

  <div class="card mb-3 border-secondary-subtle bg-light">
    <div class="card-body py-3">
      <div class="d-flex align-items-center gap-2 mb-2">
        <span class="badge bg-secondary">Pre-Retirement Years</span>
        <strong class="text-dark">Prior to Retirement Spending Start Age: Displayed as "N/A"</strong>
      </div>
      <p class="small text-secondary mb-2">Before retirement spending begins:</p>
      <ul class="small text-secondary ps-3 mb-0">
        <li>The simulator does not model working-years wages, payroll taxes (FICA/Medicare), or everyday living expenses funded by your paycheck.</li>
        <li>To keep the projection tables focused on retirement cash flows, this column shows <strong>N/A</strong> before retirement spending begins (though any portfolio taxes on taxable yields, inherited distributions, or pre-retirement withdrawals are still modeled and shown on the <strong>Charts</strong> tab).</li>
      </ul>
    </div>
  </div>

  <div class="card border-primary-subtle bg-light">
    <div class="card-body py-3">
      <div class="d-flex align-items-center gap-2 mb-2">
        <span class="badge bg-primary">Retirement Years</span>
        <strong class="text-dark">On &amp; After Retirement Spending Start Age: Comprehensive Tax Modeling</strong>
      </div>
      <p class="small text-secondary mb-2">Beginning in the year you reach your Start Age for Retirement Spending, full federal and state tax liability is modeled dynamically each year:</p>
      <ul class="small text-secondary ps-3 mb-0">
        <li><strong>Federal &amp; State Ordinary Income Taxes:</strong> Computed on taxable income streams (such as pensions), taxable Social Security benefits, own and inherited pre-tax withdrawals (RMDs and discretionary draws), non-medical HSA withdrawals, ordinary dividends, and taxable interest.</li>
        <li><strong>Preferential Capital Gains Taxes:</strong> Computed on qualified dividends, capital gains distributions, and realized capital gains from taxable withdrawals using long-term capital gains brackets.</li>
        <li><strong>Early Withdrawal Penalties:</strong> Includes the 10% IRS penalty on non-exempt own pre-tax withdrawals before age 59½ and the 20% penalty on non-medical HSA withdrawals before age 65.</li>
        <li><strong>Other Specified Taxes:</strong> Any custom recurring or one-time taxes entered under Other Taxes.</li>
      </ul>
    </div>
  </div>
  {#snippet footer()}<button type="button" class="btn btn-secondary btn-sm" onclick={() => (taxesOpen = false)}>Close</button>{/snippet}
</Modal>

<Modal bind:open={dollarModeOpen} id="dollarModeModal" size="lg">
  {#snippet title()}<i class="fa-solid fa-circle-info me-2"></i>Real Dollars vs. Nominal Dollars{/snippet}
  <p class="mb-3 text-secondary">
    Both views display the exact same underlying simulation—only whether future amounts are adjusted for inflation changes:
  </p>

  <div class="card mb-3 border-primary-subtle bg-light">
    <div class="card-body py-3">
      <div class="d-flex align-items-center gap-2 mb-2">
        <span class="badge bg-primary">Default</span>
        <strong class="text-dark">Real Dollars (Today's Dollars)</strong>
      </div>
      <p class="small text-secondary mb-0">
        Removes projected inflation so every future balance, income stream, tax, and spending amount is expressed in <strong>today's purchasing power</strong>.
        This makes it easy to compare future retirement spending and ending wealth directly against what a dollar buys today.
      </p>
    </div>
  </div>

  <div class="card mb-3 border-secondary-subtle bg-light">
    <div class="card-body py-3">
      <div class="d-flex align-items-center gap-2 mb-2">
        <span class="badge bg-secondary">Future Dollars</span>
        <strong class="text-dark">Nominal Dollars (Actual Future-Year Dollars)</strong>
      </div>
      <p class="small text-secondary mb-0">
        Shows the actual unadjusted dollar figures expected to be paid, withdrawn, or held in each future year—including accumulated inflation over time.
        Use this view when checking raw future account balances, cash flows, and tax figures in the year they occur.
      </p>
    </div>
  </div>

  <p class="small text-muted mb-0">
    <strong>Note:</strong> Toggling between Real Dollars and Nominal Dollars updates the Monte Carlo Results card, Deterministic tables, and Charts together.
    On the Historical Stress Test tab, Ending Wealth percentiles are shown in Nominal Dollars and Guardrail spending averages are shown in Real Dollars.
  </p>
  {#snippet footer()}<button type="button" class="btn btn-secondary btn-sm" onclick={() => (dollarModeOpen = false)}>Close</button>{/snippet}
</Modal>
