/**
 * Keyboard and screen-reader support for the app's hand-built dialogs.
 *
 * Many dialogs share one pattern: a full-screen dimmed backdrop
 * (`fixed inset-0 ... bg-black/NN`, or a child `absolute inset-0 bg-black/NN`)
 * that closes the dialog when clicked, containing a panel. This module watches
 * for such overlays and, without changing each component:
 *  - marks the panel as a modal dialog (role="dialog", aria-modal),
 *  - moves focus into it and keeps Tab inside it,
 *  - closes it on Escape by doing what a click outside would do
 *    (or pressing its "Close" button when the backdrop does not close it),
 *  - returns focus to where it was when the dialog goes away.
 * The shared <Modal> component (data-ui-modal) handles all of this itself.
 */
const FOCUSABLE = 'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

interface Tracked { overlay: HTMLElement; panel: HTMLElement; backdrop: HTMLElement; restoreTo: HTMLElement | null }
const stack: Tracked[] = [];

const isDimmed = (el: Element) => /\bbg-black\/\d+/.test((el as HTMLElement).className?.toString?.() || '');

function asDialogOverlay(el: Element): Tracked | null {
  if (!(el instanceof HTMLElement) || el.dataset.dialogA11y || el.closest('[data-ui-modal]')) return null;
  const cls = el.className?.toString?.() || '';
  if (!/\bfixed\b/.test(cls) || !/\binset-0\b/.test(cls)) return null;
  const children = Array.from(el.children) as HTMLElement[];
  const childBackdrop = children.find(c => /\babsolute\b/.test(c.className?.toString?.() || '') && /\binset-0\b/.test(c.className?.toString?.() || '') && isDimmed(c));
  if (!isDimmed(el) && !childBackdrop) return null;
  const panel = children.find(c => c !== childBackdrop) || null;
  if (!panel) return null;
  return { overlay: el, panel, backdrop: childBackdrop || el, restoreTo: document.activeElement as HTMLElement | null };
}

function focusables(panel: HTMLElement): HTMLElement[] {
  return Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(e => e.offsetParent !== null || e === document.activeElement);
}

function track(t: Tracked) {
  t.overlay.dataset.dialogA11y = '1';
  if (!t.panel.getAttribute('role')) t.panel.setAttribute('role', 'dialog');
  t.panel.setAttribute('aria-modal', 'true');
  if (!t.panel.hasAttribute('tabindex')) t.panel.setAttribute('tabindex', '-1');
  const heading = t.panel.querySelector('h1, h2, h3');
  if (heading && !t.panel.getAttribute('aria-labelledby') && !t.panel.getAttribute('aria-label')) {
    if (!heading.id) heading.id = `dlg-title-${Math.random().toString(36).slice(2, 9)}`;
    t.panel.setAttribute('aria-labelledby', heading.id);
  }
  stack.push(t);
  // Focus the first field (or button) unless something inside is already focused
  requestAnimationFrame(() => {
    if (t.panel.contains(document.activeElement)) return;
    const first = t.panel.querySelector<HTMLElement>('[autofocus], input:not([type="hidden"]), textarea, select') || focusables(t.panel)[0];
    (first || t.panel).focus({ preventScroll: true });
  });
}

function untrackRemoved() {
  for (let i = stack.length - 1; i >= 0; i--) {
    const t = stack[i];
    if (!document.body.contains(t.overlay)) {
      stack.splice(i, 1);
      if (t.restoreTo && document.body.contains(t.restoreTo)) t.restoreTo.focus({ preventScroll: true });
    }
  }
}

function scan(root: ParentNode) {
  if (root instanceof Element) { const t = asDialogOverlay(root); if (t) track(t); }
  root.querySelectorAll?.('.fixed.inset-0').forEach(el => { const t = asDialogOverlay(el); if (t) track(t); });
}

function onKeyDown(e: KeyboardEvent) {
  const top = stack[stack.length - 1];
  if (!top || !document.body.contains(top.overlay)) return;
  if (e.key === 'Escape' && !e.defaultPrevented) {
    e.preventDefault();
    const overlay = top.overlay;
    top.backdrop.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    // Backdrop did not close it: use the dialog's own close/cancel button.
    setTimeout(() => {
      if (!document.body.contains(overlay)) return;
      const btn = top.panel.querySelector<HTMLElement>('[aria-label="Close"], [aria-label="Cancel"]')
        || Array.from(top.panel.querySelectorAll<HTMLElement>('button')).find(b => /^(cancel|close|✕)$/i.test((b.innerText || '').trim()));
      btn?.click();
    }, 0);
    return;
  }
  if (e.key === 'Tab') {
    const items = focusables(top.panel);
    if (items.length === 0) { e.preventDefault(); top.panel.focus(); return; }
    const first = items[0]; const last = items[items.length - 1];
    if (!top.panel.contains(document.activeElement)) { e.preventDefault(); first.focus(); return; }
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
}

let installed = false;
export function installDialogA11y(): void {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  const mo = new MutationObserver((records) => {
    for (const r of records) r.addedNodes.forEach(n => { if (n instanceof Element) scan(n); });
    untrackRemoved();
  });
  mo.observe(document.body, { childList: true, subtree: true });
  document.addEventListener('keydown', onKeyDown);
  scan(document.body);
}
