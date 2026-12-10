// Small controls every page can use beside its settings: a badge that counts the settings changed
// from their defaults, and a button that puts a named set of settings back.

const RESET_ICON = 'M4 4v6h6M5.5 15a7 7 0 1 0 1.2-7.6L4 10';

/**
 * A count of settings that differ from their defaults, for a group of controls, a tab or a figure.
 * It is hidden at 0, so it shows only when something has changed. `what` names the settings for
 * screen readers, as in "2 filters changed from the defaults".
 *
 * A setting counts once however many clicks it took and however many values it holds: the Cities
 * row is one setting whether one city or two are switched off. The caller decides what one setting
 * is and passes the count.
 *
 * Returns { element, update(count) }.
 */
export function modifiedBadge(what = 'settings') {
  const element = document.createElement('span');
  element.className = 'modified-badge';
  element.hidden = true;
  const number = document.createElement('span');
  number.setAttribute('aria-hidden', 'true');
  const label = document.createElement('span');
  label.className = 'visually-hidden';
  element.append(number, label);
  const singular = what.replace(/s$/, '');
  return {
    element,
    update(count) {
      element.hidden = count <= 0;
      number.textContent = String(count);
      label.textContent = count === 1 ? `1 ${singular} changed from the default` : `${count} ${what} changed from the defaults`;
      element.dataset.tip = label.textContent;
    },
  };
}

/**
 * A button that resets one named scope, such as "Reset filters" or "Reset zoom". The label says what
 * it resets, so nothing outside that scope is expected to change. `onReset` does the resetting.
 * Returns { element, setAvailable(available) }: with nothing to reset the button is disabled, and it
 * keeps its place so the controls beside it do not move.
 */
export function resetButton(label, onReset) {
  const element = document.createElement('button');
  element.type = 'button';
  element.className = 'reset-button secondary';
  const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  icon.setAttribute('class', 'reset-icon');
  icon.setAttribute('viewBox', '0 0 24 24');
  icon.setAttribute('aria-hidden', 'true');
  icon.setAttribute('focusable', 'false');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', RESET_ICON);
  icon.append(path);
  const text = document.createElement('span');
  text.textContent = label;
  element.append(icon, text);
  element.addEventListener('click', () => onReset());
  return {
    element,
    setAvailable(available) {
      element.disabled = !available;
    },
  };
}

/**
 * The badge and the reset for one named set of settings, such as a tab's own controls: "Reset Trends
 * settings" with a count beside it. `count` returns how many of those settings differ from their
 * defaults, by the same rule as modifiedBadge; `onReset` puts them back and redraws. Both stay out of
 * the way at 0: the badge is hidden and the button disabled.
 * Returns { element, update() }; call update() whenever one of the settings may have changed.
 */
export function settingsSummary(what, count, onReset) {
  const element = document.createElement('div');
  element.className = 'settings-summary';
  const badge = modifiedBadge(`${what} settings`);
  const reset = resetButton(`Reset ${what} settings`, () => {
    onReset();
    update();
  });
  element.append(badge.element, reset.element);
  function update() {
    const changed = count();
    badge.update(changed);
    reset.setAvailable(changed > 0);
  }
  update();
  return { element, update };
}
