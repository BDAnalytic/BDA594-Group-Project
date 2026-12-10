// The format of content.js: turns its text into page nodes, fills the Recommendations scorecard's
// {placeholders}, and checks the whole file, so editing mistakes show up in the browser console.

import { content } from './content.js';
import { formatNumber } from './display.js';

const LINK = /\[([^\]]+)\]\(([^)\s]+)\)/g;
// A link or bold run, in the order they appear in the text.
const MARKUP = /\[([^\]]+)\]\(([^)\s]+)\)|\*\*([^*]+)\*\*/g;
// A page of this site, with an optional query (a dashboard link's filters) and an optional spot.
const PAGE_ADDRESS = /^[a-z0-9-]+\.html(\?[\w=&,+%.-]*)?(#[\w-]+)?$/;
const SPOT_ADDRESS = /^#[\w-]+$/;
const PLACEHOLDER = /\{(\w+)\}/g;

const CITY_CODES = ['LA', 'SD', 'SF'];
const RATINGS = ['yes', 'partly', 'no'];
const NOTE_KINDS = ['problem', 'strength'];
const LANE_FORMATS = ['own', 'nibrs'];
// Scorecard placeholders: counts shown as whole numbers, and percentages.
const COUNTS = ['rows', 'cases'];
const PERCENTAGES = ['with_time', 'with_coordinates', 'packed_offense_fields', 'packed_code_sections'];
const HOME_CARDS = ['compare', 'statistics', 'map', 'poverty'];
const EVENT_WHO = [...CITY_CODES, 'FBI', 'dashboard'];

/** True for an address content.js may link to: an https:// URL, a page of this site, or a spot on this page. */
export function isLinkAddress(address) {
  if (PAGE_ADDRESS.test(address) || SPOT_ADDRESS.test(address)) return true;
  try {
    return new URL(address).protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * The nodes for one piece of content text: [label](address) becomes a link and **words** bold text.
 * Everything else, including the label of a link with a bad address, is inserted as plain text.
 */
export function richText(text) {
  const source = String(text ?? '');
  const nodes = [];
  let end = 0;
  for (const match of source.matchAll(MARKUP)) {
    const [whole, label, address, bold] = match;
    if (match.index > end) nodes.push(document.createTextNode(source.slice(end, match.index)));
    if (bold !== undefined) {
      const strong = document.createElement('strong');
      strong.textContent = bold;
      nodes.push(strong);
    } else if (isLinkAddress(address)) {
      const link = document.createElement('a');
      link.href = address;
      link.textContent = label;
      nodes.push(link);
    } else {
      nodes.push(document.createTextNode(label));
    }
    end = match.index + whole.length;
  }
  if (end < source.length) nodes.push(document.createTextNode(source.slice(end)));
  return nodes;
}

/** A scorecard answer with its {placeholders} filled from one city's quality counts; unknown ones stay as written. */
export function fillPlaceholders(template, quality) {
  return template.replace(PLACEHOLDER, (whole, name) => {
    const value = quality?.[name];
    if (typeof value !== 'number') return whole;
    return COUNTS.includes(name) ? formatNumber(value) : `${formatNumber(value, 1)}%`;
  });
}

const isText = (value) => typeof value === 'string' && value.trim() !== '';
const isDate = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));

/**
 * Every problem in content.js, as messages naming where each one is: missing or blank text, link
 * addresses that aren't https:// or a page of this site, unknown ratings, note kinds and lane formats,
 * scorecard placeholders that don't exist, bad dates, and citations of sources that aren't listed.
 * An empty list means the file is fine.
 */
export function checkContent(source) {
  const problems = [];
  const report = (path, message) => problems.push(`content.js: ${path} ${message}`);

  const text = (path, value) => {
    if (!isText(value)) {
      report(path, 'is missing or blank');
      return;
    }
    for (const [, , address] of value.matchAll(LINK)) {
      if (!isLinkAddress(address)) report(path, `links to "${address}", which is not an https:// URL or a page of this site`);
    }
  };
  const list = (path, value, check) => {
    if (!Array.isArray(value) || value.length === 0) report(path, 'is missing or empty');
    else value.forEach((item, index) => check(`${path}[${index}]`, item));
  };
  const date = (path, value) => {
    if (!isDate(value)) report(path, `is "${value}", not a YYYY-MM-DD date`);
  };
  const oneOf = (path, value, allowed) => {
    if (!allowed.includes(value)) report(path, `is "${value}"; use one of ${allowed.join(', ')}`);
  };

  const site = source?.site;
  for (const key of ['eyebrow', 'title', 'intro']) text(`site.${key}`, site?.[key]);
  const pageIds = new Set();
  list('site.pages', site?.pages, (path, page) => {
    text(`${path}.id`, page?.id);
    text(`${path}.label`, page?.label);
    if (!PAGE_ADDRESS.test(page?.href ?? '')) report(`${path}.href`, `is "${page?.href}", not a page of this site such as about.html`);
    if (pageIds.has(page?.id)) report(`${path}.id`, `repeats "${page.id}"`);
    pageIds.add(page?.id);
  });
  for (const code of CITY_CODES) text(`site.emblems.${code}`, site?.emblems?.[code]);
  list('site.footer', site?.footer, text);

  for (const card of HOME_CARDS) {
    for (const key of ['kicker', 'title', 'link']) text(`home.cards.${card}.${key}`, source?.home?.cards?.[card]?.[key]);
  }

  for (const key of ['label', 'show']) text(`home.carousel.${key}`, source?.home?.carousel?.[key]);
  for (const key of ['day', 'week', 'month', 'year', 'years']) text(`home.carousel.periods.${key}`, source?.home?.carousel?.periods?.[key]);
  text('home.scope.title', source?.home?.scope?.title);
  for (const key of ['offenses', 'cities', 'days']) text(`home.scope.figures.${key}`, source?.home?.scope?.figures?.[key]);
  text('home.next.title', source?.home?.next?.title);
  list('home.next.links', source?.home?.next?.links, (path, link) => {
    text(`${path}.label`, link?.label);
    text(`${path}.text`, link?.text);
    if (!PAGE_ADDRESS.test(link?.href ?? '')) report(`${path}.href`, `is "${link?.href}", not a page of this site such as about.html`);
  });

  const page = source?.recommendations;
  text('recommendations.pageTitle', page?.pageTitle);
  for (const key of ['kicker', 'title', 'signature', 'note']) text(`recommendations.view.${key}`, page?.view?.[key]);
  list('recommendations.view.paragraphs', page?.view?.paragraphs, text);

  for (const key of ['title', 'intro', 'question']) text(`recommendations.scorecard.${key}`, page?.scorecard?.[key]);
  list('recommendations.scorecard.rows', page?.scorecard?.rows, (path, row) => {
    text(`${path}.label`, row?.label);
    for (const code of CITY_CODES) {
      const [rating, answer] = Array.isArray(row?.[code]) ? row[code] : [];
      oneOf(`${path}.${code}[0]`, rating, RATINGS);
      text(`${path}.${code}[1]`, answer);
      for (const [, name] of (answer ?? '').matchAll(PLACEHOLDER)) {
        if (![...COUNTS, ...PERCENTAGES].includes(name)) report(`${path}.${code}[1]`, `uses {${name}}, which is not a count or percentage in source_samples.json`);
      }
    }
  });

  for (const key of ['title', 'intro']) text(`recommendations.rawRows.${key}`, page?.rawRows?.[key]);
  for (const code of CITY_CODES) {
    list(`recommendations.rawRows.notes.${code}`, page?.rawRows?.notes?.[code], (path, note) => {
      oneOf(`${path}.kind`, note?.kind, NOTE_KINDS);
      list(`${path}.columns`, note?.columns, text);
      text(`${path}.note`, note?.note);
    });
  }

  const timeline = page?.timeline;
  for (const key of ['title', 'intro', 'hint', 'earlier']) text(`recommendations.timeline.${key}`, timeline?.[key]);
  for (const key of ['start', 'end', 'deadline', 'comparisonStart']) date(`recommendations.timeline.${key}`, timeline?.[key]);
  for (const code of CITY_CODES) {
    list(`recommendations.timeline.lanes.${code}`, timeline?.lanes?.[code], (path, stretch) => {
      const [from, to, format] = Array.isArray(stretch) ? stretch : [];
      date(`${path}[0]`, from);
      date(`${path}[1]`, to);
      oneOf(`${path}[2]`, format, LANE_FORMATS);
    });
  }
  for (const key of ['nibrs', 'own', 'deadline', 'comparisons']) text(`recommendations.timeline.legend.${key}`, timeline?.legend?.[key]);
  for (const key of EVENT_WHO) text(`recommendations.timeline.who.${key}`, timeline?.who?.[key]);
  for (const key of ['date', 'who', 'event', 'sources']) text(`recommendations.timeline.table.${key}`, timeline?.table?.[key]);
  const sourceCount = Array.isArray(page?.sources?.list) ? page.sources.list.length : 0;
  list('recommendations.timeline.events', timeline?.events, (path, event) => {
    text(`${path}.date`, event?.date);
    date(`${path}.on`, event?.on);
    oneOf(`${path}.city`, event?.city, EVENT_WHO);
    text(`${path}.label`, event?.label);
    text(`${path}.text`, event?.text);
    if (!Array.isArray(event?.sources)) report(`${path}.sources`, 'is missing; use [] for an event with no source');
    for (const number of event?.sources ?? []) {
      if (!Number.isInteger(number) || number < 1 || number > sourceCount) report(`${path}.sources`, `cites ${number}, but the Sources list has ${sourceCount}`);
    }
  });

  text('recommendations.recommendations.title', page?.recommendations?.title);
  text('recommendations.recommendations.signature', page?.recommendations?.signature);
  list('recommendations.recommendations.items', page?.recommendations?.items, (path, item) => {
    text(`${path}.title`, item?.title);
    text(`${path}.text`, item?.text);
    if (item?.evidence !== undefined) text(`${path}.evidence`, item.evidence);
  });

  text('recommendations.sources.title', page?.sources?.title);
  list('recommendations.sources.list', page?.sources?.list, (path, entry) => {
    text(`${path}.label`, entry?.label);
    if (!isLinkAddress(entry?.url ?? '') || !String(entry.url).startsWith('https://')) report(`${path}.url`, `is "${entry?.url}", not an https:// URL`);
  });
  return problems;
}

/** Checks content.js and lists each problem as a console warning. */
export function reportContentProblems() {
  for (const problem of checkContent(content)) console.warn(problem);
}
