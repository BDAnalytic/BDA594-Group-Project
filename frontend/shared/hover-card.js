// The one look every hover popup shares: a rounded card with a header strip in the series color, an
// optional large headline value, and label/value rows. Charts and maps describe what is under the
// pointer as a card model; this module turns the model into markup and shows it beside the pointer.
// Buttons get a small text-only version of the same card from their `data-tip` attribute.
//
// A card model: {
//   color,                 the header strip's color (a CSS color); omitted for a neutral header
//   title, subtitle,       the header's two lines; subtitle is optional
//   value, unit,           an optional headline number and what it measures
//   body,                  optional sentences shown when there is no number to give
//   sections: [{ heading, rows: [{ label, value, color }] }],   rows; heading and color are optional
//   note,                  an optional footnote, such as a warning about the numbers
// }

import { escapeHtml } from './display.js';

// Gap between the pointer and the card, and between the card and the window's edge.
const POINTER_GAP = 14;
const EDGE_GAP = 8;
// A pointer resting on a button for this long shows its tip; keyboard focus shows it at once.
const TIP_DELAY_MS = 400;
// How long a held card outlasts scrolling.
const HOLD_MS = 600;

/** The card's markup for a model. Every string is escaped. */
export function cardHtml(model) {
  const head = [
    `<div class="hover-card-title">${escapeHtml(model.title)}</div>`,
    model.subtitle ? `<div class="hover-card-subtitle">${escapeHtml(model.subtitle)}</div>` : '',
  ].join('');
  const parts = [`<div class="hover-card-head">${head}</div>`];
  const body = [];
  if (model.value !== undefined && model.value !== null && model.value !== '') {
    body.push(`<div class="hover-card-value">${escapeHtml(model.value)}</div>`);
    if (model.unit) body.push(`<div class="hover-card-unit">${escapeHtml(model.unit)}</div>`);
  }
  for (const sentence of [model.body ?? []].flat()) body.push(`<p class="hover-card-text">${escapeHtml(sentence)}</p>`);
  for (const section of model.sections ?? []) {
    if (!section.rows?.length) continue;
    const rows = section.rows.map((row) => {
      const dot = row.color ? `<span class="hover-card-dot" style="--tip-dot: ${escapeHtml(row.color)}"></span>` : '';
      return `<div class="hover-card-row"><span class="hover-card-label">${dot}${escapeHtml(row.label)}</span>`
        + `<span class="hover-card-number">${escapeHtml(row.value)}</span></div>`;
    }).join('');
    const heading = section.heading ? `<div class="hover-card-heading">${escapeHtml(section.heading)}</div>` : '';
    body.push(`<div class="hover-card-section">${heading}${rows}</div>`);
  }
  if (model.note) body.push(`<p class="hover-card-note">${escapeHtml(model.note)}</p>`);
  if (body.length) parts.push(`<div class="hover-card-body">${body.join('')}</div>`);
  const style = model.color ? ` style="--tip-color: ${escapeHtml(model.color)}"` : '';
  return `<div class="hover-card${model.color ? '' : ' hover-card-neutral'}"${style}>${parts.join('')}</div>`;
}

/** The card's content as one line of plain text, parts joined with ' · ', for a reader that can't hover. */
export function cardText(model) {
  const parts = [model.subtitle ? `${model.title} · ${model.subtitle}` : model.title];
  if (model.value !== undefined && model.value !== null && model.value !== '') {
    parts.push(model.unit ? `${model.value} ${model.unit}` : String(model.value));
  }
  parts.push(...[model.body ?? []].flat());
  for (const section of model.sections ?? []) {
    if (section.heading && section.rows?.length) parts.push(`${section.heading}:`);
    for (const row of section.rows ?? []) parts.push(`${row.label}: ${row.value}`);
  }
  if (model.note) parts.push(model.note);
  return parts.join(' · ');
}

/**
 * Where a box of `width` × `height` goes beside the point (x, y) in a window of `viewWidth` ×
 * `viewHeight`: right of and below the point, flipped to the other side where it would run past an
 * edge, and kept EDGE_GAP inside the window whatever happens.
 */
export function placeBeside(x, y, width, height, viewWidth, viewHeight) {
  let left = x + POINTER_GAP;
  if (left + width > viewWidth - EDGE_GAP) left = x - POINTER_GAP - width;
  let top = y + POINTER_GAP;
  if (top + height > viewHeight - EDGE_GAP) top = y - POINTER_GAP - height;
  left = Math.max(EDGE_GAP, Math.min(left, viewWidth - EDGE_GAP - width));
  top = Math.max(EDGE_GAP, Math.min(top, viewHeight - EDGE_GAP - height));
  return { left: Math.round(left), top: Math.round(top) };
}

let floating = null;
let lastPoint = null;
// Until this time a scroll leaves the card up: one shown along with a scroll the page makes itself.
let holdUntil = 0;

function floatingCard() {
  if (floating?.isConnected) return floating;
  floating = document.createElement('div');
  floating.className = 'hover-card-float';
  floating.setAttribute('aria-hidden', 'true');
  floating.hidden = true;
  document.body.append(floating);
  return floating;
}

function place(x, y) {
  const card = floatingCard();
  const { width, height } = card.getBoundingClientRect();
  const { left, top } = placeBeside(x, y, width, height, window.innerWidth, window.innerHeight);
  card.style.left = `${left}px`;
  card.style.top = `${top}px`;
}

/**
 * Shows `html` in the floating card beside the window point (x, y). With `hold`, a scroll in the next
 * moment leaves it up, for a card shown just as the page scrolls to what it describes.
 */
export function showCard(html, x, y, { hold = false } = {}) {
  holdUntil = hold ? Date.now() + HOLD_MS : 0;
  const card = floatingCard();
  card.classList.remove('hover-card-tip');
  card.innerHTML = html;
  card.hidden = false;
  lastPoint = { x, y };
  place(x, y);
}

/** Moves a shown card to follow the pointer. */
export function moveCard(x, y) {
  if (!floating || floating.hidden) return;
  lastPoint = { x, y };
  place(x, y);
}

export function hideCard() {
  if (floating) floating.hidden = true;
  lastPoint = null;
}

export function cardShown() {
  return Boolean(floating && !floating.hidden);
}

let listening = false;

/** Hides the card on a scroll, Escape, or a press anywhere but on a chart or map that shows cards. */
function listenForDismissal() {
  if (listening) return;
  listening = true;
  window.addEventListener('scroll', () => { if (Date.now() > holdUntil) hideCard(); }, { passive: true, capture: true });
  window.addEventListener('resize', hideCard);
  document.addEventListener('keydown', (event) => { if (event.key === 'Escape') hideCard(); });
  document.addEventListener('pointerdown', (event) => {
    if (!event.target.closest?.('[data-hover-cards]')) hideCard();
  });
}

/** The pointer's window position for a Plotly hover event, or the chart's middle when it has none. */
function pointerOf(event, element) {
  const source = event?.event;
  if (source && Number.isFinite(source.clientX)) return { x: source.clientX, y: source.clientY };
  const box = element.getBoundingClientRect();
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
}

/**
 * Shows a card for whatever a Plotly chart's pointer is over. `describe(points)` gets Plotly's hover
 * points and returns a card model, or null for none. Plotly's own hover box must be off for the
 * traces (hoverinfo 'none'); its hover events still fire. Safe to call after every redraw: it
 * replaces the chart's handlers rather than adding more.
 */
export function attachChartCards(element, describe) {
  listenForDismissal();
  element.dataset.hoverCards = '';
  element.hoverCardDescribe = describe;
  if (!element.hoverCardMove) {
    element.hoverCardMove = (event) => moveCard(event.clientX, event.clientY);
    element.addEventListener('mousemove', element.hoverCardMove);
  }
  if (typeof element.on !== 'function') return;
  element.removeAllListeners?.('plotly_hover');
  element.removeAllListeners?.('plotly_unhover');
  element.on('plotly_hover', (event) => {
    const model = element.hoverCardDescribe?.(event.points ?? []);
    if (!model) { hideCard(); return; }
    const { x, y } = pointerOf(event, element);
    showCard(cardHtml(model), x, y);
  });
  element.on('plotly_unhover', hideCard);
}

/** Marks a container, such as a map, whose areas show cards, so a press inside it doesn't hide them. */
export function holdCardsWithin(element) {
  listenForDismissal();
  element.dataset.hoverCards = '';
}

/* Button tips ---------------------------------------------------------------------------------- */

let tipTimer = null;
let tipFor = null;
// Whether the last input was a key rather than a press, so focus came from the keyboard.
let keyboardLast = false;

function showTip(target) {
  clearTimeout(tipTimer);
  const text = target.dataset.tip;
  if (!text) return;
  const card = floatingCard();
  card.classList.add('hover-card-tip');
  card.innerHTML = `<div class="hover-card hover-card-neutral"><div class="hover-card-body"><p class="hover-card-text">${escapeHtml(text)}</p></div></div>`;
  card.hidden = false;
  tipFor = target;
  const box = target.getBoundingClientRect();
  const { width, height } = card.getBoundingClientRect();
  // Below the button and centered on it, or above it where there is no room below.
  let top = box.bottom + 8;
  if (top + height > window.innerHeight - EDGE_GAP) top = box.top - 8 - height;
  const left = Math.max(EDGE_GAP, Math.min(box.left + box.width / 2 - width / 2, window.innerWidth - EDGE_GAP - width));
  card.style.left = `${Math.round(left)}px`;
  card.style.top = `${Math.round(Math.max(EDGE_GAP, top))}px`;
}

function hideTip() {
  clearTimeout(tipTimer);
  if (tipFor && floating?.classList.contains('hover-card-tip')) hideCard();
  tipFor = null;
}

/**
 * Shows the `data-tip` text of a button in a small card: after a short rest of the pointer, or at
 * once when the keyboard focuses it. Escape, a click, or the pointer or focus leaving hides it.
 */
export function setUpButtonTips() {
  if (document.documentElement.dataset.buttonTips) return;
  document.documentElement.dataset.buttonTips = 'on';
  listenForDismissal();
  document.addEventListener('pointerover', (event) => {
    const target = event.target.closest?.('[data-tip]');
    if (!target || target === tipFor) return;
    hideTip();
    if (event.pointerType === 'touch') return;
    tipTimer = setTimeout(() => showTip(target), TIP_DELAY_MS);
  });
  document.addEventListener('pointerout', (event) => {
    const target = event.target.closest?.('[data-tip]');
    if (target && !target.contains(event.relatedTarget)) hideTip();
  });
  document.addEventListener('focusin', (event) => {
    const target = event.target.closest?.('[data-tip]');
    if (target && keyboardLast) showTip(target);
  });
  document.addEventListener('focusout', hideTip);
  document.addEventListener('click', hideTip, true);
  document.addEventListener('keydown', (event) => {
    keyboardLast = true;
    if (event.key === 'Escape') hideTip();
  }, true);
  document.addEventListener('pointerdown', () => { keyboardLast = false; }, true);
}

/** For tests: the last point a card was shown at. */
export function lastCardPoint() {
  return lastPoint;
}
