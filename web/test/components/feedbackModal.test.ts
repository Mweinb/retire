// @vitest-environment jsdom
import { cleanup, fireEvent, render, waitFor } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import FeedbackModal from '../../src/lib/components/shared/FeedbackModal.svelte';

const ENDPOINT = 'https://formspree.io/f/mpprqvag';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('FeedbackModal', () => {
  it('submits feedback to Formspree and shows confirmation', async () => {
    let resolveFetch!: (res: Response) => void;
    const fetchMock = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const r = render(FeedbackModal, { open: true, currentPage: '/results' });
    const emailInput = document.getElementById('feedback-email') as HTMLInputElement;
    const messageInput = document.getElementById('feedback-message') as HTMLTextAreaElement;
    const submitBtn = document.querySelector('#feedbackModal button[type="submit"]') as HTMLButtonElement;

    expect(submitBtn.disabled).toBe(true);
    await fireEvent.input(messageInput, { target: { value: '   ' } });
    expect(submitBtn.disabled).toBe(true);

    await fireEvent.input(emailInput, { target: { value: ' user@example.com ' } });
    await fireEvent.input(messageInput, { target: { value: 'Great calculator!' } });
    expect(submitBtn.disabled).toBe(false);

    await fireEvent.submit(document.querySelector('#feedbackModal form')!);
    expect(submitBtn.textContent?.trim()).toBe('Sending...');
    expect(submitBtn.disabled).toBe(true);

    expect(fetchMock).toHaveBeenCalledWith(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ email: 'user@example.com', message: 'Great calculator!', page: '/results' }),
    });

    resolveFetch(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    await waitFor(() => {
      expect(document.getElementById('feedbackModal')?.textContent).toContain('Thanks! Your feedback has been sent.');
    });
    r.unmount();
  });

  it('omits empty email and reports Formspree errors', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ errors: [{ message: 'Invalid submission' }] }), { status: 422 }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const r = render(FeedbackModal, { open: true, currentPage: '/' });
    const messageInput = document.getElementById('feedback-message') as HTMLTextAreaElement;
    await fireEvent.input(messageInput, { target: { value: 'Found a bug' } });
    await fireEvent.submit(document.querySelector('#feedbackModal form')!);

    expect(fetchMock).toHaveBeenCalledWith(
      ENDPOINT,
      expect.objectContaining({
        body: JSON.stringify({ message: 'Found a bug', page: '/' }),
      }),
    );

    await waitFor(() => {
      expect(document.querySelector('#feedbackModal .alert-danger')?.textContent).toContain(
        'Could not send feedback (Invalid submission).',
      );
    });
    expect((document.getElementById('feedback-message') as HTMLTextAreaElement).value).toBe('Found a bug');
    r.unmount();
  });

  it('resets state when reopened and closes on Escape', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const r = render(FeedbackModal, { open: true, currentPage: '/manage' });
    const messageInput = document.getElementById('feedback-message') as HTMLTextAreaElement;
    await fireEvent.input(messageInput, { target: { value: 'Hello' } });
    await fireEvent.submit(document.querySelector('#feedbackModal form')!);
    await waitFor(() => {
      expect(document.getElementById('feedbackModal')?.textContent).toContain('Thanks! Your feedback has been sent.');
    });

    await fireEvent.keyDown(window, { key: 'Escape' });
    expect(document.getElementById('feedbackModal')).toBeNull();

    await r.rerender({ open: true, currentPage: '/manage' });
    expect(document.getElementById('feedback-message')).not.toBeNull();
    expect((document.getElementById('feedback-message') as HTMLTextAreaElement).value).toBe('');
    r.unmount();
  });
});
