// Recommendations page: the team's view, a scorecard of the three raw files, real rows from each, a
// NIBRS timeline, the recommendations and their sources. Every piece of text comes from content.js
// (`recommendations`); the scorecard's numbers and the real rows come from data/source_samples.json.

import { setUpBanner } from '../shared/banner.js';
import { content } from '../shared/content.js';
import { fillPlaceholders, isLinkAddress, reportContentProblems, richText } from '../shared/content-format.js';
import { themeColors } from '../shared/display.js';
import { addFigureDownloads } from '../shared/figure-export.js';
import { setUpFooter } from '../shared/footer.js';
import { setUpSectionNav } from '../shared/section-nav.js';

const CITIES = [['LA', 'Los Angeles'], ['SD', 'San Diego'], ['SF', 'San Francisco']];
const RATING_MARKS = { yes: '✓', partly: '~', no: '✗' };
// The page's tab title until content.js sets its own, or when that is missing.
const FALLBACK_TITLE = 'Recommendations';

// Timeline geometry, in px from the top of the chart: the line, a stripe per city under it, and two
// rows of badges on each side. Badges have a fixed height, so the rows never overlap.
const AXIS_Y = 150;
const STRIPE_TOP = 160;
const STRIPE_STEP = 11;
const STRIPES_END = STRIPE_TOP + CITIES.length * STRIPE_STEP;
const BADGE_HEIGHT = 46;
const ROW_GAP = 10;
const BADGE_TOPS = {
  above: [AXIS_Y - 22 - BADGE_HEIGHT, AXIS_Y - 22 - 2 * BADGE_HEIGHT - ROW_GAP],
  below: [STRIPES_END + 14, STRIPES_END + 14 + BADGE_HEIGHT + ROW_GAP],
};
const CHART_HEIGHT = BADGE_TOPS.below[1] + BADGE_HEIGHT + 8;
// Space kept between badges in one row, and the sizes used where the page has no layout (tests).
const BADGE_SPACING = 8;
const FALLBACK_TRACK_WIDTH = 1000;
const FALLBACK_BADGE_WIDTH = 150;
const POP_WIDTH = 280;

const text = content.recommendations;

function element(tag, className, value) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (value !== undefined) node.textContent = value;
  return node;
}

/** An element holding content text, with its links and bold. */
function rich(tag, value, className) {
  const node = element(tag, className);
  node.append(...richText(value));
  return node;
}

const setText = (id, value) => { document.getElementById(id).textContent = value ?? ''; };

/** [1] [2] links to the Sources list. */
function citations(numbers) {
  return (numbers ?? []).flatMap((number, index) => {
    const link = element('a', null, `[${number}]`);
    link.href = `#src-${number}`;
    return index ? [' ', link] : [link];
  });
}

function renderText() {
  document.title = text.pageTitle ?? FALLBACK_TITLE;
  setText('viewKicker', text.view.kicker);
  setText('viewTitle', text.view.title);
  document.getElementById('viewParagraphs').replaceChildren(...(text.view.paragraphs ?? []).map((paragraph) => rich('p', paragraph)));
  setText('viewSignature', text.view.signature);
  document.getElementById('viewNote').replaceChildren(...richText(text.view.note));
  setText('scorecardTitle', text.scorecard.title);
  setText('scorecardIntro', text.scorecard.intro);
  setText('rawRowsTitle', text.rawRows.title);
  setText('rawRowsIntro', text.rawRows.intro);
  setText('timelineTitle', text.timeline.title);
  setText('timelineIntro', text.timeline.intro);
  setText('timelineHint', text.timeline.hint);
  setText('recommendationsTitle', text.recommendations.title);
  setText('recommendationsSignature', text.recommendations.signature);
  setText('sourcesTitle', text.sources.title);
}

/** The events table under the chart: the full, citable version of every badge. */
function renderEventsTable() {
  const theme = themeColors();
  const headings = text.timeline.table ?? {};
  document.getElementById('eventsHead').replaceChildren(...['date', 'who', 'event', 'sources'].map((key) => {
    const cell = element('th', null, headings[key]);
    cell.scope = 'col';
    cell.setAttribute('role', 'columnheader');
    return cell;
  }));
  const rows = (text.timeline.events ?? []).map((event) => {
    const row = element('tr', `who-${event.city}`);
    row.setAttribute('role', 'row');
    if (theme.cities[event.city]) row.style.setProperty('--who', theme.cities[event.city]);
    const who = element('td', 'event-who');
    who.append(element('span', 'who-dot'), text.timeline.who?.[event.city] ?? event.city);
    const sources = element('td');
    sources.append(...citations(event.sources));
    row.append(element('td', 'event-date', event.date), who, rich('td', event.text), sources);
    // On a narrow screen the stylesheet stacks each row's cells, which drops the table's built-in
    // roles in some browsers; stating them keeps the table a table for screen readers.
    for (const cell of row.children) cell.setAttribute('role', 'cell');
    return row;
  });
  document.getElementById('eventsRows').replaceChildren(...rows);
}

/** The numbered recommendations, and the Sources list the timeline cites by number. */
function renderRecommendations() {
  const items = (text.recommendations.items ?? []).map((item) => {
    const entry = element('li');
    entry.append(element('strong', 'recommendation-title', item.title), ...richText(item.text));
    // Where the dashboard shows the problem the recommendation answers. Only some have one.
    if (item.evidence) entry.append(rich('span', item.evidence, 'recommendation-evidence'));
    return entry;
  });
  document.getElementById('recommendationList').replaceChildren(...items);
  const sources = (text.sources.list ?? []).map((source, index) => {
    const entry = element('li');
    entry.id = `src-${index + 1}`;
    if (!isLinkAddress(source.url ?? '')) {
      entry.textContent = source.label;
      return entry;
    }
    const link = element('a', null, source.label);
    link.href = source.url;
    entry.append(link);
    return entry;
  });
  document.getElementById('sourceList').replaceChildren(...sources);
}

function renderScorecard(quality) {
  const head = [text.scorecard.question, ...CITIES.map(([, name]) => name)].map((label) => {
    const cell = element('th', null, label);
    cell.scope = 'col';
    cell.setAttribute('role', 'columnheader');
    return cell;
  });
  document.getElementById('scorecardHead').replaceChildren(...head);
  const rows = (text.scorecard.rows ?? []).map((question) => {
    const row = element('tr');
    row.setAttribute('role', 'row');
    const label = element('th', null, question.label);
    label.scope = 'row';
    label.setAttribute('role', 'rowheader');
    row.append(label);
    for (const [code, name] of CITIES) {
      const [rating, answer] = question[code] ?? [];
      const cell = element('td', `rating rating-${rating}`);
      // On a narrow screen each question is a block and the stylesheet puts the city's name before
      // its answer; the roles keep the table a table for screen readers there.
      cell.dataset.city = name;
      cell.setAttribute('role', 'cell');
      cell.append(element('span', 'rating-mark', RATING_MARKS[rating] ?? ''), ` ${fillPlaceholders(answer ?? '', quality[code])}`);
      row.append(cell);
    }
    return row;
  });
  document.getElementById('scorecardRows').replaceChildren(...rows);
}

/** Wraps a horizontally scrolling element so a fade on its right edge shows while columns are hidden. */
function withScrollHint(scroller) {
  const hint = element('div', 'scroll-hint');
  hint.append(scroller);
  return hint;
}

/** Marks each scroll hint whose content runs past its right edge; reruns on scroll and resize. */
function updateScrollHints() {
  for (const hint of document.querySelectorAll('.scroll-hint')) {
    const scroller = hint.firstElementChild;
    if (!scroller) continue;
    const more = scroller.scrollLeft + scroller.clientWidth < scroller.scrollWidth - 2;
    hint.classList.toggle('more', more);
    if (!scroller.dataset.watched) {
      scroller.dataset.watched = 'true';
      scroller.addEventListener('scroll', updateScrollHints, { passive: true });
    }
  }
}

/** A card holding one city's sample rows as a table, its highlighted cells numbered to match the notes. */
function sourceCard(code, name, sample) {
  const notes = (text.rawRows.notes?.[code] ?? []).filter((entry) => entry.columns?.some((column) => sample.columns.includes(column)));
  const noteFor = new Map(notes.flatMap((entry, index) => entry.columns.map((column) => [column, { ...entry, number: index + 1 }])));

  const head = element('tr');
  head.append(...sample.columns.map((column) => element('th', null, column)));
  const body = sample.rows.map((values) => {
    const row = element('tr');
    row.append(...values.map((value, index) => {
      const note = noteFor.get(sample.columns[index]);
      const cell = element('td', value.length > 40 ? 'long' : null);
      if (note) {
        cell.classList.add(`cell-${note.kind}`);
        cell.append(element('span', 'cell-marker', String(note.number)));
      }
      cell.append(value);
      return cell;
    }));
    return row;
  });
  const table = element('table', 'stats-table source-table');
  table.append(element('thead'), element('tbody'));
  table.tHead.append(head);
  table.tBodies[0].append(...body);
  const wrap = element('div', 'stats-table-wrap');
  // A table wider than the page scrolls inside this box; the keyboard reaches it to scroll it.
  wrap.tabIndex = 0;
  wrap.setAttribute('role', 'region');
  wrap.setAttribute('aria-label', `${name} raw rows, scrollable`);
  wrap.append(table);

  const list = element('ol', 'source-notes');
  list.append(...notes.map((entry) => rich('li', entry.note, `note-${entry.kind}`)));
  const card = element('article', 'source-card');
  card.append(element('h3', null, `${name} · ${sample.file}`), withScrollHint(wrap), list);
  return card;
}

function renderSources(samples) {
  const cards = CITIES.filter(([code]) => samples[code]).map(([code, name]) => sourceCard(code, name, samples[code]));
  document.getElementById('sourceRows').replaceChildren(...cards);
}

/** A date's position along the line, from 0 at its start to 100 at its end, held to that range. */
function position(date) {
  const [start, end] = [Date.parse(text.timeline.start), Date.parse(text.timeline.end)];
  const share = ((Date.parse(date) - start) / (end - start)) * 100;
  return Math.min(Math.max(share, 0), 100);
}

function placed(className, from, to, top, height) {
  const node = element('div', className);
  node.style.left = `${position(from)}%`;
  if (to) node.style.width = `${position(to) - position(from)}%`;
  node.style.top = `${top}px`;
  if (height !== undefined) node.style.height = `${height}px`;
  return node;
}

/**
 * One event: a badge with its short label and date, a tick down to the line, and the pop-up with its
 * full text. City events take the city's color; the FBI's and the dashboard's come from the stylesheet.
 */
function eventMarker(event, index, theme) {
  const marker = element('div', `event who-${event.city}`);
  if (theme.cities[event.city]) marker.style.setProperty('--who', theme.cities[event.city]);
  marker.dataset.position = String(position(event.on));
  if (Date.parse(event.on) < Date.parse(text.timeline.start)) marker.classList.add('event-early');
  const popId = `event-pop-${index + 1}`;
  const badge = element('button', 'event-badge');
  badge.type = 'button';
  badge.style.height = `${BADGE_HEIGHT}px`;
  badge.setAttribute('aria-expanded', 'false');
  badge.setAttribute('aria-controls', popId);
  badge.append(element('span', 'event-label', event.label), element('span', 'event-date', event.date));
  // The story opens in a hover card (shared/hover-card.css): a header in the color of who it concerns.
  const pop = element('div', 'event-pop hover-card');
  pop.id = popId;
  pop.style.width = `${POP_WIDTH}px`;
  const head = element('div', 'hover-card-head');
  head.append(element('div', 'hover-card-title', event.date), element('div', 'hover-card-subtitle', text.timeline.who?.[event.city] ?? event.city));
  const sources = element('p', 'event-pop-sources hover-card-note');
  sources.append(...citations(event.sources));
  const body = element('div', 'hover-card-body');
  body.append(rich('p', event.text, 'hover-card-text'), sources);
  pop.append(head, body);
  marker.append(element('div', 'event-tick'), badge, pop);
  badge.addEventListener('click', () => openEvent(marker));
  return marker;
}

/** Opens one event's pop-up, closing any other; `null` closes them all. */
function openEvent(marker) {
  for (const other of document.querySelectorAll('.event.open')) {
    if (other === marker) continue;
    other.classList.remove('open');
    other.querySelector('.event-badge').setAttribute('aria-expanded', 'false');
  }
  if (!marker) return;
  const open = marker.classList.toggle('open');
  marker.querySelector('.event-badge').setAttribute('aria-expanded', String(open));
}

/**
 * Places each badge, in date order, in the first free row on its side of the line, starting on the
 * side opposite the previous badge, so neighbors alternate above and below and never overlap.
 * Badges are measured, so this reruns when the chart's width changes.
 */
function layoutEvents() {
  const track = document.querySelector('#eventTimeline .event-track');
  if (!track) return;
  const width = track.getBoundingClientRect().width || FALLBACK_TRACK_WIDTH;
  const taken = { above: [[], []], below: [[], []] };
  let preferred = 'above';
  for (const marker of track.querySelectorAll('.event')) {
    const badge = marker.querySelector('.event-badge');
    const badgeWidth = badge.getBoundingClientRect().width || FALLBACK_BADGE_WIDTH;
    const center = (Number(marker.dataset.position) / 100) * width;
    const left = Math.min(Math.max(center - badgeWidth / 2, 0), Math.max(width - badgeWidth, 0));
    const span = [left - BADGE_SPACING, left + badgeWidth + BADGE_SPACING];
    const other = preferred === 'above' ? 'below' : 'above';
    const slots = [[preferred, 0], [other, 0], [preferred, 1], [other, 1]];
    const fits = ([side, row]) => taken[side][row].every(([start, end]) => span[1] <= start || span[0] >= end);
    const [side, row] = slots.find(fits) ?? [preferred, 1];
    taken[side][row].push(span);
    preferred = side === 'above' ? 'below' : 'above';

    const top = BADGE_TOPS[side][row];
    marker.dataset.side = side;
    badge.style.left = `${left}px`;
    badge.style.top = `${top}px`;
    const tick = marker.querySelector('.event-tick');
    tick.style.left = `${center}px`;
    tick.style.top = `${side === 'above' ? top + BADGE_HEIGHT : AXIS_Y}px`;
    tick.style.height = `${side === 'above' ? AXIS_Y - top - BADGE_HEIGHT : top - AXIS_Y}px`;
    const pop = marker.querySelector('.event-pop');
    pop.style.left = `${Math.min(Math.max(left, 0), Math.max(width - POP_WIDTH, 0))}px`;
    pop.style.top = `${popTop(side, top, measuredHeight(pop))}px`;
  }
}

/**
 * The pop-up's top, in px from the top of the chart. It opens toward the line, next to its badge, and
 * slides along the chart's height as far as it must to stay inside: the chart scrolls sideways on
 * narrow screens, so anything past its top or bottom edge would be cut off or add a scrollbar.
 */
export function popTop(side, badgeTop, popHeight) {
  const preferred = side === 'above' ? badgeTop + BADGE_HEIGHT + 6 : badgeTop - 6 - popHeight;
  return Math.max(0, Math.min(preferred, CHART_HEIGHT - popHeight));
}

/** A closed pop-up's height, measured while shown out of sight; 0 where the page has no layout. */
function measuredHeight(pop) {
  const { display, visibility } = pop.style;
  Object.assign(pop.style, { display: 'block', visibility: 'hidden' });
  const height = pop.getBoundingClientRect().height;
  Object.assign(pop.style, { display, visibility });
  return height;
}

/**
 * The single timeline: the line with a year scale, a stripe per city (dashed in its own format, solid
 * once it used NIBRS), the FBI deadline, the dashboard's comparison window, and a badge per event.
 */
function renderTimeline() {
  const { timeline } = text;
  const theme = themeColors();
  const track = element('div', 'event-track');
  track.style.height = `${CHART_HEIGHT}px`;

  track.append(placed('event-window', timeline.comparisonStart, timeline.end, AXIS_Y - 10, STRIPES_END - AXIS_Y + 14));
  track.append(placed('event-axis', timeline.start, timeline.end, AXIS_Y - 1, 2));
  if ((timeline.events ?? []).some((event) => Date.parse(event.on) < Date.parse(timeline.start))) {
    const earlier = element('span', 'event-earlier', timeline.earlier);
    earlier.style.top = `${AXIS_Y - 7}px`;
    track.append(earlier);
  }
  const firstYear = new Date(timeline.start).getUTCFullYear();
  const endYear = new Date(timeline.end).getUTCFullYear();
  for (let year = firstYear; year < endYear; year += 1) {
    const label = placed('event-year', `${year}-01-01`, null, AXIS_Y - 18);
    label.textContent = String(year);
    track.append(label, placed('event-year-tick', `${year}-01-01`, null, AXIS_Y - 4, 8));
  }
  CITIES.forEach(([code], index) => {
    const top = STRIPE_TOP + index * STRIPE_STEP;
    const label = element('span', 'stripe-label', code);
    label.style.top = `${top - 3}px`;
    track.append(label);
    for (const [from, to, format] of timeline.lanes?.[code] ?? []) {
      const stripe = placed(`event-stripe stripe-${format}`, from, to, top);
      stripe.style.setProperty('--who', theme.cities[code]);
      track.append(stripe);
    }
  });
  track.append(placed('event-deadline', timeline.deadline, null, AXIS_Y - 12, STRIPES_END - AXIS_Y + 16));

  const markers = (timeline.events ?? []).map((event, index) => eventMarker(event, index, theme));
  track.append(...markers);

  const chart = document.getElementById('eventTimeline');
  chart.replaceChildren(track);
  layoutEvents();
  renderLegend(theme);
  updateScrollHints();
}

function renderLegend(theme) {
  const { legend } = text.timeline;
  const cities = CITIES.map(([code, name]) => {
    const chip = element('span', 'legend-city', name);
    chip.style.setProperty('--who', theme.cities[code]);
    return chip;
  });
  document.getElementById('timelineLegend').replaceChildren(
    ...cities,
    element('span', 'legend-solid', legend.nibrs),
    element('span', 'legend-dashed', legend.own),
    element('span', 'legend-deadline', legend.deadline),
    element('span', 'legend-window', legend.comparisons),
  );
}

/** Closes an open pop-up on Escape or a click anywhere outside it. */
function watchPopups() {
  document.addEventListener('keydown', (keyEvent) => {
    if (keyEvent.key !== 'Escape') return;
    const open = document.querySelector('.event.open .event-badge');
    openEvent(null);
    open?.focus();
  });
  document.addEventListener('click', (clickEvent) => {
    if (!clickEvent.target.closest?.('.event')) openEvent(null);
  });
}

/**
 * The table of contents and the section picker, one entry per section, named by the section's own
 * heading from content.js. A section without a heading is left out.
 */
function setUpNavigation() {
  const sections = [...document.querySelectorAll('.page-section')].filter((section) => section.querySelector('h2')?.textContent.trim());
  const picker = document.getElementById('sectionPicker');
  document.getElementById('pageTocList').replaceChildren(...sections.map((section) => {
    const item = element('li');
    const link = element('a', null, section.querySelector('h2').textContent);
    link.href = `#${section.id}`;
    item.append(link);
    return item;
  }));
  picker.replaceChildren(...sections.map((section) => {
    const option = element('option', null, section.querySelector('h2').textContent);
    option.value = section.id;
    return option;
  }));
  setUpSectionNav({
    layout: document.getElementById('pageLayout'),
    toc: document.getElementById('pageToc'),
    picker,
    sections,
    sectionIds: sections.map((section) => section.id),
    pickerBoxSelector: '.page-picker',
  });
}

async function init() {
  reportContentProblems();
  const outlinesDrawn = setUpBanner({
    onThemeChange: () => {
      renderTimeline();
      renderEventsTable();
    },
  });
  setUpFooter();
  renderText();
  setUpNavigation();
  renderEventsTable();
  renderRecommendations();
  renderTimeline();
  addFigureDownloads();
  watchPopups();
  let frame = 0;
  window.addEventListener('resize', () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      layoutEvents();
      updateScrollHints();
    });
  });
  document.fonts?.ready?.then(() => {
    layoutEvents();
    updateScrollHints();
  });
  try {
    const response = await fetch('data/source_samples.json');
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const { samples, quality } = await response.json();
    renderScorecard(quality);
    renderSources(samples);
    updateScrollHints();
  } catch (error) {
    console.error(error);
    const status = document.getElementById('status');
    status.textContent = `The source rows could not be loaded (${error.message}).`;
    status.classList.add('error');
  }
  await outlinesDrawn;
}

/** Resolves once the page has rendered, including the source rows and the banner's outlines. */
export const ready = init();
