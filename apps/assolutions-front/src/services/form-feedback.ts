/** Reveal the local error after Angular has rendered it, also in scrolling mobile forms. */
export function revealFormFeedback(host: HTMLElement, field?: string): void {
  setTimeout(() => {
    const target = host.querySelector<HTMLElement>(field ? '#' + field : '.as-form-feedback');
    if (!target || !target.isConnected) return;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: 'center' });
  });
}
