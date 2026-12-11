// Map tab: one panel per toggled city, in order LA, SD, SF. SD and SF are shaded by ZIP; LA by LAPD area.
// Optional per-crime rows repeat the panels for each picked crime, each row in its own hue and scale.
// Shades share one scale across a row's cities, or, with Per-city scale on, each city has its own.

import { clearArea, isSelected, selectArea, selectedArea, selectionLine } from './selection.js';
import * as L from 'https://unpkg.com/leaflet@1.9.4/dist/leaflet-src.esm.js';

import { PER_RESIDENTS } from '../shared/data.js';
import {
  NO_DATA_COLOR, SEQUENTIAL_RAMP as SEQUENTIAL, THEMES, currentTheme, formatMonth, formatNumber, formatRate,
  mapRowRamp, themeColors,
} from '../shared/display.js';
import { cardHtml, cardText, hideCard, holdCardsWithin, moveCard, showCard } from '../shared/hover-card.js';
import { besideHeading, downloadButton } from '../shared/figure-export.js';
import { categoryMatches, filters, selectionItems } from './filters.js';

/** Past this many selection items there is no room for a map row per crime. */
export const MAX_MAP_ROWS = 3;
// The deepest zoom the base tiles come in, and how long a saved image waits for sharper ones.
const TILE_MAX_ZOOM = 16;
const TILE_WAIT_MS = 10000;

const elements = Object.fromEntries([
  'mapNote', 'mapLegend', 'mapGrid', 'mapRows', 'mapRowsToggle', 'mapScaleToggle', 'mapSelection',
].map((id) => [id, document.getElementById(id)]));

/**
 * A row of city panels: { section, grid, panels, lastVisibleCount, shortTitles }, where panels maps a
 * city code to { section, map, tileLayer, areaLayer, districtLayer, note, fitted }. The combined row
 * is the page's own grid; per-crime rows add a title and a legend of their own, and are kept, hidden,
 * when the toggle is off or the selection drops them.
 */
const combined = { section: elements.mapGrid, grid: elements.mapGrid, panels: {}, lastVisibleCount: null, shortTitles: false };
const rows = new Map();
// Whether the user wants per-crime rows; they show only while the selection has at most MAX_MAP_ROWS items.
let rowsOn = false;
// Whether each city's panel is shaded on a scale of its own instead of one shared across the row.
let perCityScale = false;
let readerId = 0;
let selectionUpdate = null;

/** The map works in whole months: every month the date range touches. */
function selectedMonths() {
  return { start: filters.start.slice(0, 7), end: filters.end.slice(0, 7) };
}

function inMonths(row, months) {
  return row.month >= months.start && row.month <= months.end;
}

/** Offenses per ZIP for the city and selection. Every ZIP in the rows is listed, at 0 if none match. */
export function zipCounts(rows, city, months, matches) {
  const counts = {};
  for (const row of rows) {
    if (row.city !== city || row.zip === null) continue;
    counts[row.zip] ??= 0;
    if (inMonths(row, months) && matches(row.category)) counts[row.zip] += row.count;
  }
  return counts;
}

/** Offenses per LAPD area for the selection. Every area is listed, at 0 if none match. */
function areaCounts(data, months, matches) {
  const counts = Object.fromEntries(data.lapdDivisions.features.map((feature) => [feature.properties.area_name, 0]));
  for (const row of data.divisionMonthly) {
    if (row.city === 'LA' && row.division in counts && inMonths(row, months) && matches(row.category)) {
      counts[row.division] += row.count;
    }
  }
  return counts;
}

export function perHundredThousand(count, population) {
  return population ? (count * PER_RESIDENTS) / population : null;
}

/** Quantile class breaks: up to classes - 1 distinct lower bounds. */
export function quantileBreaks(values, classes) {
  const sorted = values.filter((value) => value !== null).sort((a, b) => a - b);
  if (!sorted.length) return [];
  const breaks = [];
  for (let i = 1; i < classes; i += 1) breaks.push(sorted[Math.floor((i * sorted.length) / classes)]);
  return [...new Set(breaks)].filter((value) => value > sorted[0]);
}

function classColor(classIndex, classCount, ramp) {
  const step = classCount > 1 ? (classIndex * (ramp.length - 1)) / (classCount - 1) : ramp.length - 1;
  return ramp[Math.round(step)];
}

function colorFor(value, breaks, ramp) {
  if (value === null) return NO_DATA_COLOR;
  const classIndex = breaks.filter((lowerBound) => value >= lowerBound).length;
  return classColor(classIndex, breaks.length + 1, ramp);
}

/**
 * A row's legend, as HTML: one row per quantile class in the ramp's shades, plus a no-data row when
 * some values are null and others aren't. Empty markup when every value is null, since there is
 * then nothing to classify. The ramp is the combined row's blue unless given.
 */
export function legendHtml({ breaks, values, measure, ramp = SEQUENTIAL }) {
  const format = measure === 'rate' ? formatRate : formatNumber;
  const known = values.filter((value) => value !== null);
  if (!known.length) return '';
  const bounds = [Math.min(...known), ...breaks, Math.max(...known)];
  const classCount = breaks.length + 1;
  const items = [];
  for (let i = 0; i < classCount; i += 1) {
    const range = `${format(bounds[i])} – ${format(bounds[i + 1])}`;
    items.push(`<div><span class="legend-swatch" style="--swatch:${classColor(i, classCount, ramp)}"></span>${range}</div>`);
  }
  if (known.length < values.length) {
    items.push('<div><span class="legend-swatch no-data"></span>No residents or no population data</div>');
  }
  const title = measure === 'rate' ? 'Offenses per 100,000 residents' : 'Offenses';
  return `<strong>${title}</strong>${items.join('')}`;
}

/** Hover card rows for census values; missing values show as n/a. */
function censusRows(populationLabel, { population, income, homeValue, povertyRate }) {
  const show = (label, value, format) => ({ label, value: value == null ? 'n/a' : format(value) });
  const dollars = (value) => `$${formatNumber(value)}`;
  return [
    show(populationLabel, population, formatNumber),
    show('Median household income', income, dollars),
    show('Median home value', homeValue, dollars),
    show('Poverty rate', povertyRate, (value) => `${formatNumber(value, 1)}%`),
  ];
}

/**
 * The top of an area's hover card: its offenses as the selected measure, then both measures as rows.
 * head: { color, title, subtitle }.
 */
function crimeCard(head, count, population) {
  const rate = perHundredThousand(count, population);
  const rows = [{ label: 'Offenses', value: formatNumber(count) }];
  if (rate !== null) rows.push({ label: 'Per 100,000 residents', value: formatRate(rate) });
  const headline = filters.measure === 'rate'
    ? { value: rate === null ? 'n/a' : formatRate(rate), unit: 'offenses per 100,000 residents' }
    : { value: formatNumber(count), unit: 'offenses' };
  return { ...head, ...headline, sections: [{ rows }] };
}

function zipCard(color, zip, placeName, count, socio) {
  const card = crimeCard({ color, title: `ZIP ${zip}`, subtitle: placeName || null }, count, socio?.Total_Population);
  if (!socio) return { ...card, note: 'No socioeconomic data' };
  card.sections.push({
    heading: 'Census',
    rows: censusRows(`Population (${socio.Year})`, {
      population: socio.Total_Population,
      income: socio.Median_Household_Income,
      homeValue: socio.Median_Home_Value,
      povertyRate: socio.Poverty_Rate,
    }),
  });
  return card;
}

/** properties: an LAPD division's properties; estimate: its row of lapd_area_socioeconomic.json, if any. */
function areaCard(color, properties, count, estimate) {
  const head = { color, title: properties.area_full_name, subtitle: `${properties.bureau} Bureau` };
  const card = crimeCard(head, count, estimate?.population);
  if (!estimate) return { ...card, note: 'No census estimates' };
  card.sections.push({
    heading: `Estimated from ZIPs (${estimate.year})`,
    rows: censusRows('Population', {
      population: estimate.population,
      income: estimate.median_household_income,
      homeValue: estimate.median_home_value,
      povertyRate: estimate.poverty_rate,
    }),
  });
  return card;
}

/** Features, value lookup, hover card lookup and notes for San Diego or San Francisco, shaded by ZIP. */
function zipCityData(data, code, months, matches) {
  const counts = zipCounts(data.zipMonthly, code, months, matches);
  const zipOf = (feature) => feature.properties.ZIP_CODE;
  const valueOf = (feature) => {
    const zip = zipOf(feature);
    return filters.measure === 'rate' ? perHundredThousand(counts[zip], data.socio[zip]?.Total_Population) : counts[zip];
  };
  const cardOf = (feature) => {
    const zip = zipOf(feature);
    return zipCard(themeColors().cities[code], zip, feature.properties.name, counts[zip], data.socio[zip]);
  };
  // properties.city marks ZIPs overlapping the city's map box; the rest are out-of-area addresses.
  const features = data.zipShapes.features.filter((feature) => feature.properties.city === code && zipOf(feature) in counts);
  const notes = ['Each ZIP is shaded by the selected measure. Hover a ZIP for its crime and socioeconomic values.',
    'ZIPs outside the city area are left off the map but still count in the totals.'];
  if (code === 'SF') notes.push('Dashed lines are the current SFPD districts.');
  if (filters.measure === 'rate') notes.push('Rates use each ZIP\'s most recent population estimate.');
  return { features, valueOf, cardOf, idOf: zipOf, values: features.map(valueOf), notes };
}

/** Features, value lookup, hover card lookup and notes for Los Angeles, shaded by LAPD area. */
function lapdCityData(data, months, matches) {
  const counts = areaCounts(data, months, matches);
  const nameOf = (feature) => feature.properties.area_name;
  const valueOf = (feature) => {
    const count = counts[nameOf(feature)];
    return filters.measure === 'rate' ? perHundredThousand(count, data.areaSocio[nameOf(feature)]?.population) : count;
  };
  const cardOf = (feature) => areaCard(themeColors().cities.LA, feature.properties, counts[nameOf(feature)], data.areaSocio[nameOf(feature)]);
  const features = data.lapdDivisions.features;
  const notes = [
    'LAPD reports crime locations by area only, so each of its 21 areas is shaded by the selected measure.',
    'Hover an area for its offenses and census values.',
    'An area\'s population, income, home value and poverty rate are estimated from ZIP data:',
    'each ZIP overlapping the area counts in proportion to the share of the ZIP\'s area inside it, as if residents were spread evenly.',
  ];
  if (filters.measure === 'rate') notes.push('Rates use each area\'s estimated population.');
  return { features, valueOf, cardOf, idOf: nameOf, values: features.map(valueOf), notes };
}

/**
 * Creates a city's panel in the row's grid: heading with a download button, note and its own Leaflet
 * map. A per-crime row's panels save under the row's title and the city's.
 */
function createPanel(data, code, row) {
  const section = document.createElement('section');
  section.className = 'map-city';
  section.dataset.city = code;

  const title = document.createElement('h3');
  title.className = 'map-city-title';
  const unit = code === 'LA' ? 'LAPD areas' : 'ZIP codes';
  title.textContent = row.shortTitles ? data.cities[code].name : `${data.cities[code].name} · ${unit}`;

  const note = document.createElement('p');
  note.className = 'map-city-note';

  // The panel's own legend, filled only while Per-city scale is on.
  const legend = document.createElement('div');
  legend.className = 'map-legend map-city-legend';

  const chart = document.createElement('div');
  chart.className = 'map-chart chart';

  // The values a hover shows, without a pointer: pick an area by name and read them as text.
  // Picking one also marks it, exactly as a click on the map does.
  const reader = document.createElement('div');
  reader.className = 'map-area-reader';
  const readerLabel = document.createElement('label');
  readerLabel.className = 'field-label';
  readerId += 1;
  readerLabel.htmlFor = `mapAreaReader${readerId}`;
  readerLabel.textContent = code === 'LA' ? 'Read an area\'s values' : 'Read a ZIP code\'s values';
  const areaPicker = document.createElement('select');
  areaPicker.id = readerLabel.htmlFor;
  const areaValues = document.createElement('p');
  areaValues.className = 'map-area-values';
  areaValues.setAttribute('role', 'status');
  reader.append(readerLabel, areaPicker, areaValues);
  areaPicker.addEventListener('change', () => {
    if (areaPicker.value) {
      if (!isSelected(code, areaPicker.value)) selectArea(code, areaPicker.value);
    } else if (selectedArea()?.city === code) {
      clearArea();
    }
  });

  section.append(title, note, legend, chart, reader);
  row.grid.append(section);
  // A press on the map shows an area's card rather than closing it.
  holdCardsWithin(chart);

  const map = L.map(chart);
  const tileLayer = L.tileLayer(THEMES[currentTheme()].tiles, { attribution: 'Tiles &copy; Esri', maxZoom: TILE_MAX_ZOOM, crossOrigin: true }).addTo(map);
  const panel = { section, code, map, tileLayer, areaLayer: null, districtLayer: null, selectedLayer: null, note, legend, fitted: false, areaPicker, areaValues };

  const figureName = () => (row.title ? `${row.title.textContent} · ${title.textContent}` : title.textContent);
  besideHeading(title, downloadButton(figureName, (width) => mapCanvas(panel, width)));
  return panel;
}

/** Base tiles from up to two zoom levels deeper than on screen, added over the panel's own; resolves once they load. */
async function sharperTiles(panel) {
  const extraZoom = Math.max(0, Math.min(2, TILE_MAX_ZOOM - panel.map.getZoom()));
  const sharp = L.tileLayer(THEMES[currentTheme()].tiles, {
    tileSize: 256 / 2 ** extraZoom,
    zoomOffset: extraZoom,
    maxZoom: TILE_MAX_ZOOM,
    crossOrigin: true,
  });
  const loaded = new Promise((resolve) => { sharp.once('load', resolve); });
  sharp.addTo(panel.map);
  await Promise.race([loaded, new Promise((resolve) => { setTimeout(resolve, TILE_WAIT_MS); })]);
  return sharp;
}

/** Draws an element's on-screen box onto the canvas, `ratio` times its size, relative to `origin`. */
function drawAt(context, source, origin, ratio) {
  const box = source.getBoundingClientRect();
  const left = Math.round((box.left - origin.left) * ratio);
  const top = Math.round((box.top - origin.top) * ratio);
  const right = Math.round((box.right - origin.left) * ratio);
  const bottom = Math.round((box.bottom - origin.top) * ratio);
  context.drawImage(source, left, top, right - left, bottom - top);
}

/**
 * The panel's map as a canvas `width` pixels wide: base tiles up to two zoom levels deeper than on
 * screen, so streets stay sharp, then the shaded areas and the tile credit. It draws the tiles and
 * shapes directly, because an html-to-image copy holds every tile inside one SVG, which crashes Safari.
 */
async function mapCanvas(panel, width) {
  const container = panel.map.getContainer();
  const origin = container.getBoundingClientRect();
  const ratio = width / origin.width;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = Math.round(origin.height * ratio);
  const context = canvas.getContext('2d');
  context.fillStyle = getComputedStyle(container).backgroundColor;
  context.fillRect(0, 0, canvas.width, canvas.height);

  const sharp = await sharperTiles(panel);
  try {
    for (const tile of sharp.getContainer().querySelectorAll('img')) {
      if (tile.complete && tile.naturalWidth) drawAt(context, tile, origin, ratio);
    }
  } finally {
    sharp.remove();
  }

  const shapes = container.querySelector('.leaflet-overlay-pane svg');
  if (shapes) {
    const box = shapes.getBoundingClientRect();
    const copy = shapes.cloneNode(true);
    copy.setAttribute('width', String(box.width * ratio));
    copy.setAttribute('height', String(box.height * ratio));
    copy.style.transform = '';
    const image = new Image();
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(copy))}`;
    await image.decode();
    context.drawImage(image, Math.round((box.left - origin.left) * ratio), Math.round((box.top - origin.top) * ratio));
  }

  drawCredit(context, container.querySelector('.leaflet-control-attribution'), ratio);
  return canvas;
}

/** The tile credit in the bottom right corner, as Leaflet shows it. */
function drawCredit(context, credit, ratio) {
  if (!credit) return;
  const style = getComputedStyle(credit);
  const padding = 5 * ratio;
  context.font = `${parseFloat(style.fontSize) * ratio}px ${style.fontFamily}`;
  context.textBaseline = 'middle';
  const text = credit.textContent.trim();
  const boxWidth = context.measureText(text).width + 2 * padding;
  const boxHeight = parseFloat(style.fontSize) * ratio * 1.6;
  const { width, height } = context.canvas;
  context.fillStyle = style.backgroundColor;
  context.fillRect(width - boxWidth, height - boxHeight, boxWidth, boxHeight);
  context.fillStyle = style.color;
  context.fillText(text, width - boxWidth + padding, height - boxHeight / 2);
}

/**
 * Shades a panel's areas. Hovering an area shows its hover card beside the pointer, in the page
 * rather than inside the map, so the map's edge never cuts it off; a tap shows it too. Clicking an
 * area selects it (selection.js), and the selected one is drawn with a heavy outline in the theme's
 * ink, on top of its neighbors. Its shade is the same either way.
 */
function paintPanel(panel, { features, valueOf, cardOf, idOf }, breaks, ramp) {
  if (panel.areaLayer) panel.map.removeLayer(panel.areaLayer);
  const outline = themeColors().text;
  panel.selectedLayer = null;
  panel.areaLayer = L.geoJSON(features, {
    style: (feature) => ({
      fillColor: colorFor(valueOf(feature), breaks, ramp), fillOpacity: 0.75,
      ...(isSelected(panel.code, idOf(feature)) ? { color: outline, weight: 4 } : { color: '#ffffff', weight: 1 }),
    }),
    onEachFeature: (feature, layer) => {
      layer.hoverCard = cardOf(feature);
      const show = (event) => {
        const point = event?.originalEvent;
        if (point && Number.isFinite(point.clientX)) showCard(cardHtml(layer.hoverCard), point.clientX, point.clientY);
      };
      layer.on('mouseover', show);
      layer.on('mousemove', (event) => moveCard(event.originalEvent.clientX, event.originalEvent.clientY));
      layer.on('mouseout', hideCard);
      layer.on('click', (event) => {
        selectArea(panel.code, idOf(feature));
        show(event);
      });
      if (isSelected(panel.code, idOf(feature))) panel.selectedLayer = layer;
    },
  }).addTo(panel.map);
  panel.selectedLayer?.bringToFront();

  // The picker under the map lists the same areas by name, and shows the marked one's values.
  const nameOf = (card) => (card.subtitle ? `${card.title} · ${card.subtitle}` : card.title);
  const options = features.map((feature) => ({ id: String(idOf(feature)), card: cardOf(feature) }))
    .map((option) => ({ ...option, label: nameOf(option.card) }))
    .sort((a, b) => a.label.localeCompare(b.label));
  const none = document.createElement('option');
  none.value = '';
  none.textContent = panel.code === 'LA' ? 'Choose an area…' : 'Choose a ZIP code…';
  panel.areaPicker.replaceChildren(none, ...options.map(({ id, label }) => {
    const option = document.createElement('option');
    option.value = id;
    option.textContent = label;
    return option;
  }));
  const marked = options.find(({ id }) => isSelected(panel.code, id));
  panel.areaPicker.value = marked ? marked.id : '';
  panel.areaValues.textContent = marked ? cardText(marked.card) : '';
}

/** Brings the selected area into view on the top row's map and opens its values, after a link from Correlation. */
export function showSelectedArea() {
  const area = selectedArea();
  const panel = area && combined.panels[area.city];
  if (!panel?.selectedLayer) return;
  // On a narrow screen the three maps are stacked, and this one may be far down the page.
  panel.section.scrollIntoView?.({ block: 'center' });
  panel.map.panTo(panel.selectedLayer.getBounds().getCenter());
  // A narrow map has no room for the values beside the area; the selection line already names it.
  if ((panel.map.getSize?.().x ?? Infinity) < 480) return;
  // The pan brings the area to the map's middle, so its card opens there, through the scroll just made.
  const box = panel.map.getContainer?.().getBoundingClientRect() ?? { left: 0, top: 0, width: 0, height: 0 };
  showCard(cardHtml(panel.selectedLayer.hoverCard), box.left + box.width / 2, box.top + box.height / 2, { hold: true });
}

/**
 * Draws one row's panels for the categories `matches` accepts: the toggled cities in city order,
 * each fitted to its city the first time it shows and whenever the number of panels changes, and
 * shaded on one quantile scale pooled across the row, or with Per-city scale on, each on a scale and
 * legend of its own. Returns { breaks, pooled, cityData }: the row's shared scale, which its legend
 * shows only while the scale is shared.
 */
function paintRow(row, data, visible, months, matches, ramp) {
  row.grid.style.setProperty('--cities', String(visible.length));
  const countChanged = visible.length !== row.lastVisibleCount;
  row.lastVisibleCount = visible.length;
  const cityData = {};

  for (const code of Object.keys(data.cities)) {
    row.panels[code] ??= createPanel(data, code, row);
    const panel = row.panels[code];
    const show = visible.includes(code);
    panel.section.hidden = !show;
    if (!show) continue;
    panel.map.invalidateSize();
    if (!panel.fitted || countChanged) {
      panel.map.fitBounds(data.cities[code].bounds);
      panel.fitted = true;
    }
    cityData[code] = code === 'LA' ? lapdCityData(data, months, matches) : zipCityData(data, code, months, matches);
  }

  const pooled = visible.flatMap((code) => cityData[code].values);
  const breaks = quantileBreaks(pooled, ramp.length);
  for (const code of visible) {
    const panel = row.panels[code];
    const own = perCityScale ? quantileBreaks(cityData[code].values, ramp.length) : breaks;
    paintPanel(panel, cityData[code], own, ramp);
    panel.legend.innerHTML = perCityScale
      ? legendHtml({ breaks: own, values: cityData[code].values, measure: filters.measure, ramp })
      : '';
    if (code === 'SF') {
      if (panel.districtLayer) panel.map.removeLayer(panel.districtLayer);
      panel.districtLayer = L.geoJSON(data.sfDistricts, {
        interactive: false,
        style: { color: themeColors().outline, weight: 2, dashArray: '5 4', fill: false },
      }).addTo(panel.map);
    }
  }
  return { breaks, pooled, cityData };
}

/** The per-crime row for a selection item, created once: a title, its own legend and a grid of panels. */
function ensureRow(item) {
  const key = `${item.kind}:${item.name}`;
  if (rows.has(key)) return rows.get(key);
  const section = document.createElement('section');
  section.className = 'map-row';
  section.dataset.item = item.name;

  const title = document.createElement('h3');
  title.className = 'map-row-title';
  title.textContent = item.name;

  const legend = document.createElement('div');
  legend.className = 'map-legend';

  const grid = document.createElement('div');
  grid.className = 'map-grid';

  section.append(title, legend, grid);
  const row = { section, title, legend, grid, panels: {}, lastVisibleCount: null, shortTitles: true };
  rows.set(key, row);
  return row;
}

/**
 * Draws the combined row from the shared filters, with one pooled color scale and legend, then a row
 * per selection item below it when the Per-crime rows toggle is on and there are at most MAX_MAP_ROWS
 * items. Each per-crime row has its own hue, legend and scale pooled across its panels.
 */
export function renderMap(data) {
  const visible = Object.keys(data.cities).filter((code) => filters.cities.includes(code));
  const months = selectedMonths();

  const all = paintRow(combined, data, visible, months, (category) => categoryMatches(data, category), SEQUENTIAL);
  for (const code of visible) combined.panels[code].note.textContent = all.cityData[code].notes.join(' ');
  elements.mapLegend.innerHTML = perCityScale ? '' : legendHtml({ breaks: all.breaks, values: all.pooled, measure: filters.measure });
  elements.mapScaleToggle.setAttribute('aria-pressed', String(perCityScale));

  const items = selectionItems(data);
  const rowsAllowed = items.length <= MAX_MAP_ROWS;
  // The toggle shows what is drawn; the user's choice returns once the selection fits again.
  elements.mapRowsToggle.disabled = !rowsAllowed;
  elements.mapRowsToggle.setAttribute('aria-pressed', String(rowsAllowed && rowsOn));
  const shown = rowsAllowed && rowsOn ? items : [];
  for (const row of rows.values()) row.section.hidden = true;
  shown.forEach((item, i) => {
    const row = ensureRow(item);
    row.section.hidden = false;
    elements.mapRows.append(row.section); // appending in item order keeps the rows in that order
    const ramp = mapRowRamp(i);
    const picked = new Set(item.categories);
    const own = paintRow(row, data, visible, months, (category) => picked.has(category), ramp);
    row.legend.innerHTML = perCityScale ? '' : legendHtml({ breaks: own.breaks, values: own.pooled, measure: filters.measure, ramp });
  });

  const sharedNotes = [`Map counts use whole months: ${formatMonth(months.start)} – ${formatMonth(months.end)}.`];
  if (perCityScale && visible.length >= 2) {
    sharedNotes.push('Each city has its own scale and legend: a shade shows where an area ranks within its city, so the same shade can mean different values in different cities. Turn off "Per-city scale" to compare cities.');
  } else if (filters.measure === 'count' && visible.length >= 2) {
    sharedNotes.push('Counts are not comparable across cities: an LAPD area is a much larger unit than a ZIP. Choose "Per 100,000 residents" to compare.');
  }
  if (!rowsAllowed) {
    sharedNotes.push(`Per-crime rows need ${MAX_MAP_ROWS} or fewer crimes, counting a whole group as one.`);
  } else if (shown.length) {
    sharedNotes.push(perCityScale
      ? 'Each per-crime row has its own color, and each of its maps its own scale.'
      : 'Each per-crime row has its own color and scale, pooled across its panels: a shade means the same value across a row, but not across rows or the top row.');
  }
  elements.mapNote.textContent = sharedNotes.join(' ');

  selectionUpdate ??= selectionLine(elements.mapSelection, data, {
    link: { label: 'Show in Correlation', tab: 'correlation' },
    detail: (area) => (filters.cities.includes(area.city) ? '' : 'Its city is switched off in the filters'),
  });
  selectionUpdate();
}

/** Sentences a saved map carries: the months it covers and how far its shades can be compared. */
export function mapContext() {
  return [elements.mapNote.textContent.trim()].filter(Boolean);
}

function allRows() {
  return [combined, ...rows.values()];
}

/**
 * Tells Leaflet to re-read the size of every showing panel's container, which has no size while
 * the tab is hidden. It doesn't move the view: panels are fitted to their city in paintRow.
 */
export function resizeMap() {
  for (const row of allRows()) {
    if (row.section.hidden) continue;
    for (const panel of Object.values(row.panels)) if (!panel.section.hidden) panel.map.invalidateSize();
  }
}

/** Swaps the base map tiles for the theme, on every panel of every row. */
export function setMapTheme(theme) {
  for (const row of allRows()) {
    for (const panel of Object.values(row.panels)) panel.tileLayer.setUrl(THEMES[theme].tiles);
  }
}

/** Wires the Per-crime rows and Per-city scale toggles; panels are created lazily by renderMap. */
export function setUpMap(data) {
  elements.mapScaleToggle.addEventListener('click', () => {
    perCityScale = !perCityScale;
    renderMap(data);
  });
  elements.mapRowsToggle.addEventListener('click', () => {
    rowsOn = !rowsOn;
    renderMap(data);
  });
}
