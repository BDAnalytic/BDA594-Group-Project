// Pill buttons, used by the filter bar and each tab's controls: one pressed at a time, or multi-select.

function makePill({ value, label }) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'pill';
  button.dataset.value = value;
  button.textContent = label;
  return button;
}

/**
 * Turns `container` into a row of pills. Options are { value, label, divider }; a divider
 * pill gets a visible gap before it, to group a long row.
 *
 * Single choice (default): `value` is the pressed pill's value. onChange(value) runs when a
 * different pill is clicked, and the component presses it itself.
 *
 * With { multiple: true }: `value` is { pressed, mixed }, lists of pill values painted
 * aria-pressed "true" and "mixed". `pressed` is required; `mixed` is optional and, when left
 * out, no pill is half-pressed. The same shape goes to select(). Clicking any pill reports its
 * value through onChange without changing the paint; the caller works out the new state and
 * passes it to select().
 *
 * Returns { value, setOptions(options, selected), select(value), setDisabled(disabled) }.
 */
export function createPills(container, options, value, onChange = () => {}, { multiple = false } = {}) {
  let current = value;

  const stateOf = (pillValue) => {
    if (!multiple) return String(pillValue === current);
    if (current.pressed.includes(pillValue)) return 'true';
    return current.mixed?.includes(pillValue) ? 'mixed' : 'false';
  };

  const paint = () => {
    for (const pill of container.children) pill.setAttribute('aria-pressed', stateOf(pill.dataset.value));
  };

  // Reuses existing pills so keyboard focus survives a re-render.
  const setOptions = (next, selected = current) => {
    current = selected;
    const existing = new Map([...container.children].map((pill) => [pill.dataset.value, pill]));
    const wanted = new Set(next.map((option) => option.value));
    for (const [optionValue, pill] of existing) if (!wanted.has(optionValue)) pill.remove();
    next.forEach((option, i) => {
      const pill = existing.get(option.value) ?? makePill(option);
      pill.textContent = option.label;
      pill.classList.toggle('divider', Boolean(option.divider));
      if (container.children[i] !== pill) container.insertBefore(pill, container.children[i] ?? null);
    });
    paint();
  };

  container.addEventListener('click', (event) => {
    const pill = event.target.closest('button.pill');
    if (!pill || pill.disabled) return;
    if (multiple) {
      onChange(pill.dataset.value);
      return;
    }
    if (pill.dataset.value === current) return;
    current = pill.dataset.value;
    paint();
    onChange(current);
  });

  setOptions(options, value);
  return {
    get value() { return current; },
    setOptions,
    select(next) { current = next; paint(); },
    setDisabled(disabled) { for (const pill of container.children) pill.disabled = disabled; },
  };
}
