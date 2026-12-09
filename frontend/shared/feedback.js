// What the page tells the reader about its own state: loading, nothing to show, data that is missing
// or partial, and failures. Every page and figure uses these, so the states look and read alike.
//
// A zero is a result, not a state: a figure whose answer is 0 draws 0. `empty` is for a selection
// that matches no records, and `missing` for data the sources do not hold, which is never shown as 0.

// How each kind looks and how it is announced. `status` is read out when the reader is idle;
// `alert` interrupts, so only a failure uses it.
const KINDS = {
  loading: { role: 'status' },
  info: { role: 'status' },
  empty: { role: 'status' },
  missing: { role: 'status' },
  partial: { role: 'status' },
  error: { role: 'alert' },
};

/**
 * A message block for one state: 'loading', 'info', 'empty' (no records match), 'missing' (the data
 * does not exist), 'partial' (shown, with a known gap) or 'error'. `detail` is a second, quieter line,
 * such as what to change or what stays as it was. `action` is { label, onClick } for one button,
 * such as Try again.
 */
export function stateMessage(kind, message, { detail = '', action = null } = {}) {
  if (!(kind in KINDS)) throw new Error(`Unknown state "${kind}"`);
  const block = document.createElement('div');
  block.className = `state-message state-${kind}`;
  block.setAttribute('role', KINDS[kind].role);
  const text = document.createElement('p');
  text.className = 'state-text';
  text.textContent = message;
  block.append(text);
  if (detail) {
    const more = document.createElement('p');
    more.className = 'state-detail';
    more.textContent = detail;
    block.append(more);
  }
  if (action) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'secondary state-action';
    button.textContent = action.label;
    button.addEventListener('click', action.onClick);
    block.append(button);
  }
  return block;
}

/**
 * Shows one state message at the start of `container`, replacing the one this function put there
 * before. With no `kind`, it only clears that message. Returns the message, or null.
 */
export function showState(container, kind = null, message = '', options = {}) {
  container.querySelector(':scope > .state-message')?.remove();
  if (!kind) return null;
  const block = stateMessage(kind, message, options);
  container.prepend(block);
  return block;
}

/**
 * Tells screen-reader users something that sighted readers can see happen, such as a figure being
 * saved. The page keeps one polite live region for these; a new message replaces the last.
 */
export function announce(message) {
  let region = document.getElementById('announcer');
  if (!region) {
    region = document.createElement('div');
    region.id = 'announcer';
    region.className = 'visually-hidden';
    region.setAttribute('role', 'status');
    region.setAttribute('aria-live', 'polite');
    document.body.append(region);
  }
  // Cleared first, so the same message twice in a row is announced twice.
  region.textContent = '';
  region.textContent = message;
}
