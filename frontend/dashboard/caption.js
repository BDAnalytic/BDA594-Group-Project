// What a figure saved from the dashboard says above the picture: its name, the selection it was drawn
// from, the note that stands under it on the page, the LA warning when it applies, and a map's color
// key. The words are the page's own, read from the page as it is when the figure is saved, so the
// image cannot say something the screen did not.

import { describeSelection } from './filters.js';

const HEADS = '.figure-head, .correlation-head';

/** The note under the figure whose heading row holds `button`: the first one before the next figure starts. */
function figureNote(button) {
  const head = button.closest(HEADS);
  for (let node = head?.nextElementSibling; node; node = node.nextElementSibling) {
    if (node.matches(`${HEADS}, h2, h3`)) break;
    if (node.matches('.chart-note')) return withoutInstructions(node.textContent.trim());
  }
  return '';
}

/** A note without the sentences that tell the reader how to work the chart, which a picture cannot do. */
export function withoutInstructions(note) {
  return note.split(/(?:\. +)/).filter((sentence) => !/^(Hover|Drag|Click)\b/.test(sentence)).join('. ');
}

/**
 * A map legend on the page as { title, items: [{ color, label }] }. A legend shared by several cities
 * has a swatch per city in each row; `city` picks the one for the map being saved.
 */
function legendOf(element, city) {
  if (!element) return null;
  const swatchOf = (item) => item.querySelector(`.legend-swatch[data-city="${city}"]`) ?? item.querySelector('.legend-swatch');
  const items = [...element.querySelectorAll('div')].map((item) => ({
    color: window.getComputedStyle(swatchOf(item)).backgroundColor,
    label: item.textContent.trim(),
  }));
  return { title: element.querySelector('strong')?.textContent ?? '', items };
}

/**
 * The caption for the figure `button` saves, named `name`. `contextFor` maps a tab to a function
 * giving sentences that tab's figures need and do not carry in their own notes, such as the months
 * a map covers.
 */
export function dashboardCaption(data, { button, name }, contextFor = {}) {
  const panel = button.closest('[role="tabpanel"]');
  if (!panel) return null;
  const tab = panel.id.replace(/Panel$/, '');
  // A Correlation chart's heading carries its ρ and n, which its file name leaves out.
  const heading = tab === 'correlation' ? button.closest(HEADS)?.querySelector('h3')?.textContent.trim() : '';
  const lines = [describeSelection(data), ...(contextFor[tab]?.() ?? [])];
  const note = figureNote(button);
  if (note) lines.push(note);
  const warning = document.getElementById('filterNote');
  if (warning && !warning.hidden && !lines.some((line) => /undercount/.test(line))) lines.push(warning.textContent.trim());
  const legend = tab === 'map'
    // A map with Per-city scale on has a legend of its own; otherwise its row's, or the shared one.
    ? legendOf(button.closest('.map-city')?.querySelector('.map-city-legend:not(:empty)')
      ?? button.closest('.map-row')?.querySelector(':scope > .map-legend')
      ?? document.getElementById('mapLegend'), button.closest('.map-city')?.dataset.city)
    : null;
  return { title: heading || name, lines, legend };
}
