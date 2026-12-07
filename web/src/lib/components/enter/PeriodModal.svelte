<!-- Add or Edit a Balance Sheet column date. -->
<script lang="ts">
  import Modal from '../shared/Modal.svelte';

  interface Props {
    open: boolean;
    mode: 'add' | 'edit';
    initialDate: string;
    /** Try to apply the date; returns an error message, or null when applied. */
    onConfirm: (date: string) => string | null;
  }
  let { open = $bindable(), mode, initialDate, onConfirm }: Props = $props();
  let date = $state('');
  let error = $state('');

  $effect.pre(() => {
    if (open) {
      date = initialDate;
      error = '';
    }
  });

  function confirm() {
    const err = onConfirm(date);
    if (err) error = err;
    else open = false;
  }

  const isAdd = $derived(mode === 'add');
  const modalId = $derived(isAdd ? 'addPeriodModal' : 'editPeriodModal');
  const inputId = $derived(isAdd ? 'addPeriodDate' : 'editPeriodDate');
  const errorId = $derived(isAdd ? 'addPeriodError' : 'editPeriodError');
  const confirmId = $derived(isAdd ? 'confirmAddPeriod' : 'confirmEditPeriod');
</script>

<Modal id={modalId} size="sm" bind:open>
  {#snippet title()}
    <i class={['fa me-2', isAdd ? 'fa-calendar-plus' : 'fa-pen-to-square']}></i>
    {isAdd ? 'Add Balance Sheet Column' : 'Edit Balance Sheet Column Date'}
  {/snippet}
  <label for={inputId} class="form-label small fw-bold text-secondary text-uppercase mb-1">Column Date</label>
  <!-- svelte-ignore a11y_autofocus -->
  <input type="date" class="form-control fw-semibold" id={inputId} min="1900-01-01" max="2200-12-31" required autofocus
    bind:value={date} oninput={() => (error = '')}
    onkeydown={(e) => { if (e.key === 'Enter') { e.preventDefault(); confirm(); } }} />
  <div class="form-text small">
    {isAdd
      ? 'Balances from the latest column are copied into the new column.'
      : 'Values in this column will move to the new date. The latest-dated column becomes Current.'}
  </div>
  {#if error}<div class="small text-danger mt-1" id={errorId}>{error}</div>{/if}
  {#snippet footer()}
    <button type="button" class="btn btn-secondary btn-sm px-3" onclick={() => (open = false)}>Cancel</button>
    <button type="button" class="btn btn-primary btn-sm px-3" id={confirmId} onclick={confirm}>
      {isAdd ? 'Add Column' : 'Save Date'}
    </button>
  {/snippet}
</Modal>
