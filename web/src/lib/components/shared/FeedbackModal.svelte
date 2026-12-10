<!-- "Leave Feedback" modal submitting to Formspree. -->
<script lang="ts">
  import Modal from './Modal.svelte';

  const ENDPOINT = 'https://formspree.io/f/mpprqvag';

  interface Props {
    open: boolean;
    currentPage?: string;
  }
  let { open = $bindable(), currentPage }: Props = $props();

  let email = $state('');
  let message = $state('');
  let status = $state<'idle' | 'sending' | 'sent' | 'error'>('idle');
  let error = $state('');

  $effect.pre(() => {
    if (open) {
      email = '';
      message = '';
      status = 'idle';
      error = '';
    }
  });

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    if (!message.trim()) return;
    status = 'sending';
    error = '';
    try {
      const pagePath = currentPage ?? (typeof window !== 'undefined' ? window.location.pathname : '');
      const res = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ email: email.trim() || undefined, message, page: pagePath }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.errors?.map((x: { message: string }) => x.message).join(', ') || `HTTP ${res.status}`);
      }
      status = 'sent';
      email = '';
      message = '';
    } catch (err) {
      status = 'error';
      error = err instanceof Error ? err.message : String(err);
    }
  }
</script>

<Modal id="feedbackModal" bind:open>
  {#snippet title()}Leave Feedback{/snippet}
  {#if status === 'sent'}
    <p class="mb-0">Thanks! Your feedback has been sent.</p>
  {:else}
    <form onsubmit={submit}>
      <div class="mb-3">
        <label for="feedback-email" class="form-label">Email (optional, if you'd like a reply)</label>
        <input id="feedback-email" type="email" class="form-control" bind:value={email} placeholder="you@example.com" />
      </div>

      <div class="mb-3">
        <label for="feedback-message" class="form-label">Message</label>
        <textarea id="feedback-message" class="form-control" rows="6" style="resize: vertical;" bind:value={message} required></textarea>
      </div>

      {#if status === 'error'}
        <div class="alert alert-danger" role="alert">Could not send feedback ({error}).</div>
      {/if}

      <button type="submit" class="btn btn-primary" disabled={status === 'sending' || !message.trim()}>
        {status === 'sending' ? 'Sending...' : 'Send'}
      </button>
    </form>
  {/if}
</Modal>
