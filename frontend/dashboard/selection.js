// The one area the reader has picked out: a ZIP code in San Diego or San Francisco, or an LAPD area
// in Los Angeles. Clicking a point on a Correlation chart or an area on a map selects it, and both
// tabs then mark it, so the same place can be found in each.
//
// A selection is emphasis only. It filters nothing and no number is worked out again because of it.
// It lasts until it is cleared or the page is reloaded, and it is never stored.
//
// The two tabs use the same units for each city (Correlation plots exactly the areas the Map shades),
// so an area's id means the same place in both: a ZIP code for SD and SF, an LAPD area name for LA.
// A ZIP is never matched to an LAPD area or the other way round.

let selected = null;
const listeners = new Set();
let openTab = () => {};

/** The selected area as { city, id }, or null. */
export const selectedArea = () => selected;

export const isSelected = (city, id) => selected !== null && selected.city === city && selected.id === String(id);

/** Selects an area, or clears the selection when that area is already the selected one. */
export function selectArea(city, id) {
  selected = isSelected(city, id) ? null : { city, id: String(id) };
  for (const listener of listeners) listener(selected);
}

export function clearArea() {
  if (!selected) return;
  selected = null;
  for (const listener of listeners) listener(selected);
}

/** Calls `listener(area)` after every change of the selection. */
export function onAreaChange(listener) {
  listeners.add(listener);
}

/** Tells the selection how to open a dashboard tab, for the links between the two tabs. */
export function setTabOpener(opener) {
  openTab = opener;
}

/** "ZIP 92101, San Diego" or "Central LAPD area, Los Angeles". */
export function areaName(data, area) {
  const place = area.city === 'LA' ? `${area.id} LAPD area` : `ZIP ${area.id}`;
  return `${place}, ${data.cities[area.city]?.name ?? area.city}`;
}

/**
 * A line in `container` that names the selected area, with a link to the other tab and a Clear
 * button; hidden while nothing is selected. `link` is { label, tab, then }: the button's text, the
 * tab it opens and what to do once it is open. `detail(area)` may add a sentence, such as why the
 * area is not drawn on this tab.
 * Returns update(), to call whenever the tab is drawn.
 */
export function selectionLine(container, data, { link, detail = () => '' }) {
  container.classList.add('selection-line');
  container.setAttribute('role', 'status');
  const text = document.createElement('span');
  const go = document.createElement('button');
  go.type = 'button';
  go.className = 'pill secondary selection-link';
  go.textContent = link.label;
  go.addEventListener('click', () => {
    openTab(link.tab);
    link.then?.();
  });
  const clear = document.createElement('button');
  clear.type = 'button';
  clear.className = 'pill secondary selection-clear';
  clear.textContent = 'Clear selection';
  clear.addEventListener('click', clearArea);
  container.replaceChildren(text, go, clear);
  return function update() {
    container.hidden = !selected;
    if (!selected) return;
    const strong = document.createElement('strong');
    strong.textContent = areaName(data, selected);
    const more = detail(selected);
    text.replaceChildren('Selected: ', strong, more ? `. ${more}` : '');
  };
}
