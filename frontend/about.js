// About page entry point: checks about-content.js, which holds all of the page's text, reports its
// problems to the console, wires the theme toggle and the section navigation, and renders every
// section: hero, statistics, narratives, methodology diagram, datasets, limitations, personnel and
// affiliation. Text is always inserted as text.

import { content } from './about-content.js';

// Required fields and their types: 'text' is a non-blank string, 'number' a finite number and 'list'
// a non-empty array.
const REQUIRED_FIELDS = {
  project: { groupName: 'text', pageTitle: 'text', eyebrow: 'text', title: 'text', subtitle: 'text', description: 'text' },
  stats: { note: 'text', total: 'number' },
  statsFigure: { label: 'text', unit: 'text' },
  statsCities: { city: 'text', name: 'text', offenses: 'number' },
  steps: { id: 'text', kind: 'text', title: 'text', short: 'text', description: 'text' },
  links: { from: 'text', to: 'text' },
  datasets: { id: 'text', group: 'text', name: 'text', provider: 'text', description: 'text' },
  limitations: { id: 'text', title: 'text', prose: 'list', documented: 'list' },
  documented: { text: 'text', source: 'text' },
  personnel: { id: 'text', fullName: 'text', primaryRole: 'text', biography: 'text', contributions: 'text' },
  socialLinks: { label: 'text', url: 'text' },
  affiliation: {
    institution: 'text', courseCode: 'text', courseTitle: 'text', semester: 'text', instructor: 'text', projectType: 'text',
  },
};

const HAS_TYPE = {
  text: (value) => typeof value === 'string' && value.trim() !== '',
  number: (value) => typeof value === 'number' && Number.isFinite(value),
  list: (value) => Array.isArray(value) && value.length > 0,
};

const NARRATIVES = ['introduction', 'motivation', 'objectives', 'researchQuestions', 'methodologyOverview', 'acknowledgments'];
const STAT_FIGURES = ['offenses', 'cities', 'coverage', 'datasets'];
const STEP_LISTS = ['technologies', 'inputs', 'outputs', 'limitations'];
const DATASET_LISTS = ['variables', 'limitations'];
const DATASET_TEXT = [
  'sourceStatus', 'geographicCoverage', 'timeCoverage', 'recordsLabel', 'size', 'format', 'updateFrequency',
  'usage', 'processing', 'license',
];
const AFFILIATION_LINKS = ['courseWebsite', 'projectReport', 'projectVideo'];

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

/** Names of the required fields an entry lacks or holds with the wrong type. */
const invalidFields = (entry, fields) => Object.entries(fields)
  .filter(([field, type]) => !HAS_TYPE[type](entry[field]))
  .map(([field]) => field);

/**
 * True for an absolute https:// URL with a host. The slashes are required: a browser resolves
 * "https:host" against an https: page as a relative path, not as the host.
 */
function isHttpsUrl(url) {
  if (typeof url !== 'string' || !url.startsWith('https://')) return false;
  try {
    return new URL(url).hostname !== '';
  } catch {
    return false;
  }
}

const problem = (kind, where, detail) => ({ kind, where, message: `${where} ${detail} and is left out` });

/** Records one problem when an entry lacks a valid required field; returns whether it has them all. */
function hasFields(where, entry, fields, problems) {
  const invalid = invalidFields(entry, fields);
  if (invalid.length) problems.push(problem('missing-field', where, `lacks a valid ${invalid.join(', ')}`));
  return invalid.length === 0;
}

/** A copy of an object that must be present, with each invalid required field reported and set to null. */
function checkObject(where, object, fields, problems) {
  if (!isObject(object)) {
    problems.push(problem('missing-field', where, 'is missing'));
    return Object.fromEntries(Object.keys(fields).map((field) => [field, null]));
  }
  const kept = { ...object };
  for (const field of invalidFields(object, fields)) {
    problems.push(problem('missing-field', `${where}.${field}`, 'is missing or has the wrong type'));
    kept[field] = null;
  }
  return kept;
}

/** A rejected value for a warning: a string is quoted, anything else is named by its type only. */
const describeValue = (value) => (typeof value === 'string' ? `"${value}"` : `a ${typeof value}`);

/** Returns the URL when it is an absolute https:// URL, otherwise null plus a problem. Absent URLs stay null. */
function checkUrl(where, url, problems) {
  if (url == null) return null;
  if (isHttpsUrl(url)) return url;
  problems.push(problem('bad-url', where, `is not an absolute https:// URL (${describeValue(url)})`));
  return null;
}

/** An optional text field: the string, or null when absent or blank. A value that is not text is reported and dropped. */
function optionalText(where, value, problems) {
  if (value == null) return null;
  if (typeof value !== 'string') {
    problems.push(problem('missing-field', where, `is not text (${describeValue(value)})`));
    return null;
  }
  return value.trim() ? value : null;
}

/** An optional count: a whole number of zero or more, or null. Anything else is reported and dropped. */
function optionalCount(where, value, problems) {
  if (value == null) return null;
  if (Number.isInteger(value) && value >= 0) return value;
  problems.push(problem('missing-field', where, `is not a count (${describeValue(value)})`));
  return null;
}

/** Reports a list that is absent when required, or present but not an array; returns whether it is an array. */
function isListOrOptional(where, list, required, problems) {
  if (Array.isArray(list)) return true;
  if (list == null && !required) return false;
  problems.push(problem('missing-field', where, list == null ? 'is missing' : 'is not a list'));
  return false;
}

/** Keeps the non-blank strings of a list. A required list that is absent or keeps none is reported. */
function checkTextList(where, list, problems, { required = false } = {}) {
  if (!isListOrOptional(where, list, required, problems)) return [];
  const kept = [];
  list.forEach((item, index) => {
    if (HAS_TYPE.text(item)) kept.push(item);
    else problems.push(problem('missing-field', `${where}[${index}]`, 'is empty'));
  });
  if (required && !kept.length) problems.push(problem('missing-field', where, 'has no text'));
  return kept;
}

/**
 * Keeps the entries of a list that `check` accepts, and the first kept entry for each id. An entry
 * whose id repeats a kept one is reported and left out, and `check` still runs on it so its other
 * problems are reported too. Problems name entries by their position in the original list.
 * `check(entry, where)` returns the cleaned entry, or null after recording why it is left out.
 * `accept(cleaned, where)`, when given, is the last test, run in list order on an entry that has
 * passed every other: it returns whether to keep the entry, after recording why not. Only a kept
 * entry reserves its id, so an entry rejected at any stage never makes a later one a duplicate. An
 * absent optional list is empty; a required list that is absent or keeps no entries is reported.
 */
function checkList(where, list, problems, check, { required = false, accept = () => true } = {}) {
  if (!isListOrOptional(where, list, required, problems)) return [];
  const keptIds = new Set();
  const kept = [];
  list.forEach((entry, index) => {
    const at = `${where}[${index}]`;
    if (!isObject(entry)) {
      problems.push(problem('missing-field', at, 'is not an object'));
      return;
    }
    const repeatsId = HAS_TYPE.text(entry.id) && keptIds.has(entry.id);
    if (repeatsId) problems.push(problem('duplicate-id', at, `repeats the id "${entry.id}"`));
    const cleaned = check(entry, at);
    if (!cleaned || repeatsId || !accept(cleaned, at)) return;
    if (HAS_TYPE.text(cleaned.id)) keptIds.add(cleaned.id);
    kept.push(cleaned);
  });
  if (required && !kept.length) problems.push(problem('missing-field', where, 'has no valid entries'));
  return kept;
}

/** Keeps each listed optional field as a clean text list on a copy of the entry. */
function withTextLists(entry, where, fields, problems) {
  const lists = fields.map((field) => [field, checkTextList(`${where}.${field}`, entry[field], problems)]);
  return { ...entry, ...Object.fromEntries(lists) };
}

/** The section ids in page order, without blanks or repeats. */
function checkSectionIds(sectionIds, problems) {
  const kept = [];
  sectionIds.forEach((id, index) => {
    const where = `sections[${index}]`;
    if (!HAS_TYPE.text(id)) problems.push(problem('missing-field', where, 'is missing id'));
    else if (kept.includes(id)) problems.push(problem('duplicate-id', where, `repeats the id "${id}"`));
    else kept.push(id);
  });
  return kept;
}

function checkMethodology(methodology, problems) {
  if (!isObject(methodology)) problems.push(problem('missing-field', 'methodology', 'is missing'));
  const source = isObject(methodology) ? methodology : {};
  const steps = checkList('methodology.steps', source.steps, problems, (step, where) => (
    hasFields(where, step, REQUIRED_FIELDS.steps, problems) ? withTextLists(step, where, STEP_LISTS, problems) : null
  ), { required: true });
  const stepIds = new Set(steps.map((step) => step.id));

  // The kept links so far, as each step's outputs. A link adds its edge only once it is kept.
  const outputs = new Map([...stepIds].map((id) => [id, []]));
  const reaches = (from, goal) => {
    const pending = [from];
    const seen = new Set();
    while (pending.length) {
      const id = pending.pop();
      if (id === goal) return true;
      if (seen.has(id)) continue;
      seen.add(id);
      pending.push(...outputs.get(id));
    }
    return false;
  };

  // One pass in content order. A link is kept only when it has its required fields and two known
  // endpoints (`check`, which tests each supplied endpoint even when the other is missing), its id
  // repeats no kept link's (checkList), and it closes no loop with the links kept before it
  // (`accept`). Only a kept link reserves its id and adds its edge, so a link rejected for any reason
  // never makes a later one a duplicate or a loop.
  const links = checkList('methodology.links', source.links, problems, (link, where) => {
    const hasRequired = hasFields(where, link, REQUIRED_FIELDS.links, problems);
    const unknown = [link.from, link.to].filter((id) => HAS_TYPE.text(id) && !stepIds.has(id));
    if (unknown.length) problems.push(problem('unknown-step', where, `points to an unknown step (${unknown.join(', ')})`));
    return hasRequired && !unknown.length ? link : null;
  }, {
    required: true,
    accept: (link, where) => {
      if (reaches(link.to, link.from)) {
        problems.push(problem('cycle', where, `would close a loop back to "${link.from}" (${link.from} > ${link.to})`));
        return false;
      }
      outputs.get(link.from).push(link.to);
      return true;
    },
  });
  return { steps, links };
}

/**
 * A person's links, image and program are checked even when the entry itself is left out, so every
 * bad value is reported. A blank program becomes null; one that is not text is reported and dropped.
 */
function checkPerson(member, where, problems) {
  const hasRequired = hasFields(where, member, REQUIRED_FIELDS.personnel, problems);
  const socialLinks = checkList(`${where}.socialLinks`, member.socialLinks, problems, (link, linkWhere) => {
    const linkHasRequired = hasFields(linkWhere, link, REQUIRED_FIELDS.socialLinks, problems);
    const url = checkUrl(`${linkWhere}.url`, link.url, problems);
    return linkHasRequired && url ? { ...link, url } : null;
  });
  const profileImage = checkUrl(`${where}.profileImage`, member.profileImage, problems);
  const academicProgram = optionalText(`${where}.academicProgram`, member.academicProgram, problems);
  if (!hasRequired) return null;
  return { ...withTextLists(member, where, ['secondaryResponsibilities'], problems), academicProgram, profileImage, socialLinks };
}

/** The optional limitation icon: one of the named icons, or null. Anything else is reported and dropped. */
function checkIcon(where, icon, problems) {
  if (icon == null) return null;
  if (typeof icon === 'string' && Object.hasOwn(LIMITATION_ICONS, icon)) return icon;
  problems.push(problem('missing-field', where, `is not a supported icon (${describeValue(icon)})`));
  return null;
}

/**
 * A limitation keeps only its valid prose and documented items, and is left out when either runs
 * out. An unsupported icon is dropped and the limitation keeps its text.
 */
function checkLimitation(limitation, where, problems) {
  if (!hasFields(where, limitation, REQUIRED_FIELDS.limitations, problems)) return null;
  const icon = checkIcon(`${where}.icon`, limitation.icon, problems);
  const prose = checkTextList(`${where}.prose`, limitation.prose, problems, { required: true });
  const documented = checkList(`${where}.documented`, limitation.documented, problems, (item, itemWhere) => (
    hasFields(itemWhere, item, REQUIRED_FIELDS.documented, problems) ? item : null
  ), { required: true });
  if (prose.length && documented.length) return { ...limitation, icon, prose, documented };
  problems.push(problem('missing-field', where, 'has no valid prose or documented items left'));
  return null;
}

/**
 * Checks the content module, and the page's section ids when given, and returns
 * `{ content, sectionIds, problems }`: a copy of the content with invalid entries left out, the section
 * ids without blanks or repeats, and one problem per issue as `{ kind, where, message }`.
 *
 * Kinds: `duplicate-id` (within datasets, methodology steps, personnel, limitations or sections),
 * `missing-field` (a required field, entry or list that is absent, blank, empty or of the wrong type,
 * or an optional value that is malformed: optional text that is not text, a dataset record count
 * that is not a whole number of zero or more, or a limitation icon that is not one of the named
 * icons), `unknown-step` (a methodology link to no step), `cycle` (a methodology link that, with the
 * links kept before it, would lead back to its own source, so the diagram's rows would have no order)
 * and `bad-url` (a link or profile image URL that is not an absolute https:// URL). `where` names each
 * entry by its position in the original lists.
 *
 * What stays visible, in three cases:
 * - An invalid single value is omitted: it becomes null, and the card, limitation or object holding
 *   it stays with every valid field. This covers malformed optional text, record counts and icons, a
 *   bad dataset source link, and a bad profile image, which leaves the initials badge. Blank optional
 *   text becomes null without a problem.
 * - A malformed item in a list is filtered out and the rest of the list stays: a blank text item, a
 *   social link with a bad URL, a documented item without its source, and so on. A list field that is
 *   not a list at all becomes empty.
 * - A required field that is missing or of the wrong type removes a list entry whole: a dataset,
 *   step, link, member, limitation, social link or documented item. A limitation left with no prose
 *   or documented items goes too. The standalone project, stats and affiliation objects are never
 *   removed: the missing field becomes null and their other fields stay visible.
 * Optional lists may be absent. The checked-in content produces no problems.
 */
export function validateContent(source, sectionIds = []) {
  const problems = [];
  const input = isObject(source) ? source : {};

  const project = checkObject('project', input.project, REQUIRED_FIELDS.project, problems);
  const stats = checkObject('stats', input.stats, REQUIRED_FIELDS.stats, problems);
  stats.cities = checkList('stats.cities', input.stats?.cities, problems, (city, where) => (
    hasFields(where, city, REQUIRED_FIELDS.statsCities, problems) ? city : null
  ), { required: true });
  const figureSource = isObject(input.stats?.figures) ? input.stats.figures : {};
  stats.figures = Object.fromEntries(STAT_FIGURES.map((name) => [
    name, checkObject(`stats.figures.${name}`, figureSource[name], REQUIRED_FIELDS.statsFigure, problems),
  ]));

  if (!isObject(input.narratives)) problems.push(problem('missing-field', 'narratives', 'is missing'));
  const narrativeSource = isObject(input.narratives) ? input.narratives : {};
  const narratives = Object.fromEntries(NARRATIVES.map((name) => [
    name, checkTextList(`narratives.${name}`, narrativeSource[name], problems, { required: true }),
  ]));

  // Optional dataset fields are normalized here, so the cards never see a blank or malformed value.
  const datasets = checkList('datasets', input.datasets, problems, (dataset, where) => {
    const hasRequired = hasFields(where, dataset, REQUIRED_FIELDS.datasets, problems);
    const url = checkUrl(`${where}.url`, dataset.url, problems);
    const texts = Object.fromEntries(DATASET_TEXT.map((field) => [field, optionalText(`${where}.${field}`, dataset[field], problems)]));
    const records = optionalCount(`${where}.records`, dataset.records, problems);
    return hasRequired ? { ...withTextLists(dataset, where, DATASET_LISTS, problems), ...texts, records, url } : null;
  }, { required: true });

  const personnel = checkList('personnel', input.personnel, problems, (member, where) => (
    checkPerson(member, where, problems)
  ), { required: true });
  const limitations = checkList('limitations', input.limitations, problems, (item, where) => (
    checkLimitation(item, where, problems)
  ), { required: true });

  const affiliation = checkObject('affiliation', input.affiliation, REQUIRED_FIELDS.affiliation, problems);
  for (const field of AFFILIATION_LINKS) {
    affiliation[field] = checkUrl(`affiliation.${field}`, affiliation[field], problems);
  }

  return {
    content: {
      ...input,
      project,
      stats,
      narratives,
      methodology: checkMethodology(input.methodology, problems),
      datasets,
      limitations,
      personnel,
      sharedResponsibilities: checkTextList('sharedResponsibilities', input.sharedResponsibilities, problems),
      affiliation,
    },
    sectionIds: checkSectionIds(sectionIds, problems),
    problems,
  };
}

const elements = Object.fromEntries([
  'themeToggle', 'themeToggleText', 'aboutLayout', 'aboutToc', 'sectionPicker', 'status',
].map((id) => [id, document.getElementById(id)]));

const shellSections = [...document.querySelectorAll('.about-section')];

/** Applies a theme. The toggle's label names the action it offers, so it carries no pressed state. */
function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  elements.themeToggleText.textContent = theme === 'dark' ? 'Light mode' : 'Dark mode';
  elements.themeToggle.title = theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';
}

/** Marks one section current in the table of contents and the picker. */
function markCurrent(id) {
  for (const link of elements.aboutToc.querySelectorAll('a')) {
    if (link.getAttribute('href') === `#${id}`) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  }
  elements.sectionPicker.value = id;
}

/** The decoded URL fragment, or an empty string when it is malformed. */
function hashId() {
  try {
    return decodeURIComponent(window.location.hash.slice(1));
  } catch {
    // A stray "%" in the hash is not a section name.
    return '';
  }
}

/** The section named by the URL hash, or the first section when the hash names none or is malformed. */
function hashSection(sectionIds) {
  const id = hashId();
  return sectionIds.includes(id) ? id : sectionIds[0];
}

/**
 * Keeps the first control for each section and removes, with a warning, any control that repeats
 * an earlier one or points to no section. `targetOf` returns the section id a control points to,
 * or null when it points to none; `describe` names the control's target in the warning.
 */
function pruneControls(controls, { label, targetOf, describe, remove }, sectionIds) {
  const kept = new Set();
  for (const control of controls) {
    const id = targetOf(control);
    if (sectionIds.includes(id) && !kept.has(id)) {
      kept.add(id);
      continue;
    }
    const reason = sectionIds.includes(id) ? 'repeats an earlier one' : 'has no section';
    console.warn(`The ${label} for ${describe(control)} ${reason} and is left out`);
    remove(control);
  }
}

/** The section id a link's fragment names, or null for any href that is not a fragment. */
function fragmentTarget(link) {
  const href = link.getAttribute('href') ?? '';
  return href.startsWith('#') ? href.slice(1) : null;
}

/** Removes a table-of-contents link, and its list item when no other link is left in it. */
function removeTocLink(link) {
  const item = link.closest('li');
  link.remove();
  if (item && !item.querySelector('a')) item.remove();
}

/**
 * Leaves one table-of-contents link and one picker option per section. Every link in the table of
 * contents is inspected, so one that would leave the page, such as "motivation" without its "#",
 * is removed too.
 */
function pruneNavigation(sectionIds) {
  pruneControls([...elements.aboutToc.querySelectorAll('a')], {
    label: 'table-of-contents link',
    targetOf: fragmentTarget,
    describe: (link) => link.getAttribute('href') ?? '(no href)',
    remove: removeTocLink,
  }, sectionIds);
  pruneControls([...elements.sectionPicker.options], {
    label: 'section picker option',
    targetOf: (option) => option.value,
    describe: (option) => `#${option.value}`,
    remove: (option) => option.remove(),
  }, sectionIds);
}

/**
 * Gives every section one table-of-contents link and one picker option, in section order, so both
 * controls can always mark the current section. A missing control is rebuilt, with a warning, and
 * labelled from the section's other control or, failing that, its heading.
 */
function restoreNavigation(sections) {
  const linkFor = (id) => [...elements.aboutToc.querySelectorAll('a')].find((link) => fragmentTarget(link) === id);
  const optionFor = (id) => [...elements.sectionPicker.options].find((option) => option.value === id);
  const list = elements.aboutToc.querySelector('ol') ?? elements.aboutToc;

  for (const section of sections) {
    const { id } = section;
    const labelSource = linkFor(id) ?? optionFor(id) ?? section.querySelector('h2');
    const label = labelSource?.textContent.trim() || id;

    let link = linkFor(id);
    if (!link) {
      console.warn(`The table-of-contents link for #${id} was missing and is restored`);
      link = document.createElement('a');
      link.setAttribute('href', `#${id}`);
      link.textContent = label;
      document.createElement('li').append(link);
    }
    list.append(link.closest('li') ?? link);

    let option = optionFor(id);
    if (!option) {
      console.warn(`The section picker option for #${id} was missing and is restored`);
      option = document.createElement('option');
      option.value = id;
      option.textContent = label;
    }
    elements.sectionPicker.append(option);
  }
}

// How far below a section's anchor position its top may sit and still count as reached, which
// absorbs fractional scroll positions.
const ACTIVATION_SLACK = 8;

/**
 * The activation line, in pixels from the viewport top: where an anchor jump leaves a section's top
 * (its scroll-margin-top, which differs between the desktop and mobile layouts) plus the slack.
 * Kept between 1 and the viewport height so the observer's band above it always fits.
 */
function activationLine(sections) {
  const anchorOffset = parseFloat(window.getComputedStyle(sections[0]).scrollMarginTop) || 0;
  return Math.max(1, Math.min(anchorOffset + ACTIVATION_SLACK, window.innerHeight));
}

/** How far the page can scroll, in pixels; zero or less when it fits the viewport. */
const scrollableDistance = () => document.documentElement.scrollHeight - window.innerHeight;

/**
 * Whether a scrollable page is scrolled to its end. One pixel is allowed for fractional scrolling,
 * but the unscrolled top never counts.
 */
function isAtPageBottom() {
  const maxScroll = scrollableDistance();
  return maxScroll > 0 && window.scrollY > 0 && window.scrollY >= maxScroll - 1;
}

// The section the reader last asked for, by link, picker or address, while the jump to it lasts.
// `reachedBottom` records that the jump ended at the bottom of the page.
const jump = { target: null, reachedBottom: false };

function startJump(id) {
  jump.target = id;
  jump.reachedBottom = false;
}

function endJump() {
  jump.target = null;
  jump.reachedBottom = false;
}

const SCROLL_KEYS = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' ']);

// Where those keys act on the control itself instead of scrolling the page.
const KEY_CONSUMERS = 'input, select, textarea, button, [contenteditable]';

/**
 * Whether input means the reader is scrolling the page: a wheel turn, a touch drag, a press on the
 * page's own scrollbar (which targets the root element), or a scroll key outside a form control.
 * Other keys and presses, such as Shift or a tap on a button, leave a jump alone.
 */
function takesOverScrolling(event) {
  if (event.type === 'keydown') return SCROLL_KEYS.has(event.key) && !event.target.closest?.(KEY_CONSUMERS);
  if (event.type === 'pointerdown') return event.target === document.documentElement;
  return true;
}

/** Whether a click follows a link in this page: an uncanceled primary click with no modifier key. */
const isPlainActivation = (event) => !event.defaultPrevented && event.button === 0
  && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

/**
 * Ends a jump once it is over: when its target reaches the activation line above the bottom, when
 * scrolling stops anywhere above the bottom (an interrupted jump), or when the reader scrolls away
 * from the bottom the jump ended at.
 */
function settleJump(lastReachedId, atBottom, scrollEnded) {
  if (!jump.target) return;
  if (atBottom) jump.reachedBottom = true;
  else if (scrollEnded || jump.reachedBottom || lastReachedId === jump.target) endJump();
}

/**
 * The current section: the last one whose top is at or above the activation line, so a section
 * reached by an anchor jump is current even while the end of the previous section is still on screen.
 * At the bottom of a scrollable page, sections after that one can never reach the line, though they
 * are all on screen. There the target of a jump that ended at the bottom wins if it is one of them;
 * otherwise, as after the reader scrolls there, the last section does. A page that fits the
 * viewport cannot scroll, so it keeps the hash target, or the first section when the hash names none.
 * Each call also ends a jump that is over; `scrollEnded` says the call follows a scrollend event.
 */
function currentSectionId(sections, scrollEnded = false) {
  if (scrollableDistance() <= 0) return hashSection(sections.map((section) => section.id));
  const line = activationLine(sections);
  const reached = sections.filter((section) => section.getBoundingClientRect().top <= line);
  const lastReached = reached.at(-1) ?? sections[0];
  const atBottom = isAtPageBottom();
  settleJump(lastReached.id, atBottom, scrollEnded);
  if (!atBottom) return lastReached.id;
  const onScreen = sections.slice(sections.indexOf(lastReached));
  const jumpedTo = onScreen.find((section) => section.id === jump.target);
  return (jumpedTo ?? sections.at(-1)).id;
}

/**
 * Follows the reader down the page with `currentSectionId`. The observer watches the one-pixel band
 * that ends at the activation line. A section's top enters the band exactly when it reaches the line,
 * so the observer fires at that moment, as well as when a section's bottom leaves the band. It is
 * rebuilt when a resize moves the line. A fast jump can carry the line from one gap between sections
 * to another, and reaching the bottom of the page can cross nothing, so scrolling also rechecks the
 * current section, at most once per animation frame, and scrollend rechecks it once scrolling stops,
 * ending any jump that stopped above the bottom. A resize can change the page height, and with it
 * whether the page is at the bottom, so every resize rechecks it too. A change in the picker's
 * clearance, which moves the activation line with no window resize, does the same through
 * `refreshScrollTracking`. Input that scrolls the page (see `takesOverScrolling`) ends any jump in
 * progress, because the reader has taken over.
 */
function watchScroll(sections) {
  const onChange = () => markCurrent(currentSectionId(sections));
  window.addEventListener('scrollend', () => markCurrent(currentSectionId(sections, true)));

  for (const type of ['wheel', 'touchmove', 'pointerdown', 'keydown']) {
    window.addEventListener(type, (event) => {
      if (takesOverScrolling(event)) endJump();
    }, { passive: true });
  }

  let frameRequested = false;
  window.addEventListener('scroll', () => {
    if (frameRequested) return;
    frameRequested = true;
    window.requestAnimationFrame(() => {
      frameRequested = false;
      onChange();
    });
  }, { passive: true });

  let observer = null;
  let margin = '';
  const observe = () => {
    const line = activationLine(sections);
    const nextMargin = `-${line - 1}px 0px -${window.innerHeight - line}px 0px`;
    if (nextMargin === margin) return;
    margin = nextMargin;
    observer?.disconnect();
    observer = new window.IntersectionObserver(onChange, { rootMargin: margin });
    for (const section of sections) observer.observe(section);
  };
  observe();
  refreshScrollTracking = () => {
    observe();
    onChange();
  };
  window.addEventListener('resize', refreshScrollTracking);
}

// Rebuilds the scroll-tracking observer when its activation line has moved, and rechecks the
// current section. Set by watchScroll; until then, and without scroll tracking, it does nothing.
let refreshScrollTracking = () => {};

/**
 * Starts a jump to a picked section through its URL fragment. When the address already holds that
 * fragment, assigning it again does nothing, so the section is scrolled to directly where the
 * browser supports it. Either way the picked section is marked current.
 */
function goToSection(id, sections) {
  updatePickerClearance();
  startJump(id);
  if (window.location.hash === `#${id}`) {
    const section = sections.find((candidate) => candidate.id === id);
    if (typeof section?.scrollIntoView === 'function') section.scrollIntoView();
  } else {
    window.location.hash = `#${id}`;
  }
  markCurrent(id);
}

/**
 * Sets --picker-clearance, the sections' narrow-screen scroll margin, to the sticky picker's
 * measured height plus REVEAL_GAP, so a jump to a section, by its fragment or by scrollIntoView,
 * leaves the heading below the picker however tall larger text makes it. A hidden picker, as on
 * wide screens, measures 0 and changes nothing; without JavaScript the stylesheet's 96 px applies.
 * When the value changes, scroll tracking refreshes, because the activation line follows it.
 */
function updatePickerClearance() {
  const height = elements.sectionPicker.closest('.about-picker')?.getBoundingClientRect().height ?? 0;
  if (height <= 0) return;
  const clearance = `${Math.ceil(height) + REVEAL_GAP}px`;
  const root = document.documentElement;
  if (root.style.getPropertyValue('--picker-clearance') === clearance) return;
  root.style.setProperty('--picker-clearance', clearance);
  refreshScrollTracking();
}

/** Keeps --picker-clearance current: on resize, when the picker itself changes size, and once the fonts load. */
function trackPickerClearance() {
  updatePickerClearance();
  window.addEventListener('resize', updatePickerClearance);
  const picker = elements.sectionPicker.closest('.about-picker');
  if (picker && 'ResizeObserver' in window) new window.ResizeObserver(updatePickerClearance).observe(picker);
  document.fonts?.ready?.then(updatePickerClearance);
}

/**
 * Keeps the first section element for each valid id and removes the rest: repeats of an earlier id
 * and sections without one, which validation has already reported. Returns the kept sections in order.
 */
function keepValidSections(sectionIds) {
  const sections = sectionIds.map((id) => shellSections.find((section) => section.id === id));
  for (const section of shellSections) {
    if (!sections.includes(section)) section.remove();
  }
  return sections;
}

/**
 * Wires the table of contents and picker to the given section ids, the first section of each id.
 * Narrow screens show the table of contents until the picker can navigate, then swap in the picker.
 */
function setUpNavigation(sectionIds) {
  const sections = keepValidSections(sectionIds);
  pruneNavigation(sectionIds);
  restoreNavigation(sections);
  elements.sectionPicker.addEventListener('change', () => goToSection(elements.sectionPicker.value, sections));
  elements.aboutLayout.classList.add('has-picker');
  trackPickerClearance();
  const tracksScroll = 'IntersectionObserver' in window && sections.length > 0;

  const markFromViewport = () => markCurrent(tracksScroll ? currentSectionId(sections) : hashSection(sectionIds));

  // Picking a section or clicking its contents link starts a jump before the hash changes, so a
  // hashchange naming the jump's target is the page's own navigation. Any other hashchange, such as
  // Back or Forward restoring an earlier position, ends the jump and lets the viewport decide;
  // without scroll tracking, the hash target or the first section is marked.
  window.addEventListener('hashchange', () => {
    const id = hashId();
    if (sectionIds.includes(id) && jump.target === id) {
      markCurrent(id);
      return;
    }
    endJump();
    markFromViewport();
  });

  // On load the browser jumps to the section the hash names, if any.
  if (sectionIds.includes(hashId())) {
    startJump(hashId());
    markCurrent(hashId());
  } else {
    markFromViewport();
  }

  // A contents link whose fragment is already in the address fires no hashchange, so its click
  // starts the jump. The browser still follows the link as usual; a modified or canceled click,
  // such as one that opens a new tab, leaves this page alone.
  elements.aboutToc.addEventListener('click', (event) => {
    if (!isPlainActivation(event)) return;
    const link = event.target.closest('a');
    const id = link && fragmentTarget(link);
    if (!sectionIds.includes(id)) return;
    startJump(id);
    markCurrent(id);
  });
  if (tracksScroll) watchScroll(sections);
}

// A render target, or null when section validation removed the section that held it. Every
// renderer skips a missing target, so one rejected section never stops the others.
const byId = (id) => document.getElementById(id);

const SVG_NS = 'http://www.w3.org/2000/svg';

/** Builds an element with text content and optional attributes; text is never parsed as markup. */
function element(tag, text = null, attributes = {}) {
  const node = document.createElement(tag);
  if (text !== null) node.textContent = text;
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  return node;
}

/** Shows a string in an element, or hides the element when the string is missing. */
function setText(id, text) {
  const node = byId(id);
  if (!node) return;
  node.hidden = !text;
  node.textContent = text ?? '';
}

/** Replaces a target's children with one element per string, each holding the string as text. */
function fill(id, tag, texts) {
  byId(id)?.replaceChildren(...texts.map((text) => element(tag, text)));
}

const fillParagraphs = (id, paragraphs) => fill(id, 'p', paragraphs);
const fillItems = (id, items) => fill(id, 'li', items);

const formatCount = (value) => (value === null ? 'Not available' : value.toLocaleString('en-US'));

/**
 * Fetches a JSON file from the page's data folder. Returns null, with a warning, when the file
 * cannot be loaded or parsed, or when `isUsable(data)` rejects its structure.
 */
async function fetchData(name, isUsable) {
  try {
    const response = await fetch(`data/${name}`);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    if (!isUsable(data)) throw new Error('unexpected structure');
    return data;
  } catch (error) {
    console.warn(`data/${name} could not be loaded (${error.message})`);
    return null;
  }
}

// The structure each renderer needs; anything else falls back as if the file were missing.
const isMetadata = (data) => isObject(data) && typeof data.shared_window_start === 'string' && Array.isArray(data.cities);
// The outline file is usable only when its projection, at the precision it is drawn with, has size.
const hasUsableOutline = (data) => isObject(data) && Array.isArray(data.features) && projectOutline(outlineAreas(data)) !== null;

// The tab title about.html carries before the content sets its own, or when that is missing.
const FALLBACK_TITLE = 'About';

/** The tab title from `project.pageTitle`, then the hero's eyebrow, title, subtitle, description and course line. */
function renderHero(project, affiliation) {
  document.title = project.pageTitle ?? FALLBACK_TITLE;
  setText('heroEyebrow', project.eyebrow);
  setText('heroTitle', project.title);
  setText('heroSubtitle', project.subtitle);
  setText('heroDescription', project.description);
  const course = [affiliation.courseCode, affiliation.courseTitle].filter(Boolean).join(': ');
  setText('heroAffiliation', [affiliation.institution, course, affiliation.semester].filter(Boolean).join(' · '));
}

const isPoint = (point) => Array.isArray(point) && Number.isFinite(point[0]) && Number.isFinite(point[1]);

// A shoelace sum this small relative to the products it adds up is floating-point error, not area.
const AREA_TOLERANCE = 1e-9;

/**
 * The area a ring of [x, y] points encloses (the shoelace formula). A closed ring, which repeats its
 * first point as its last, is normal and measures correctly. The result is 0 for degenerate
 * geometry: when every point is the same or all lie on one line. Coordinates are taken relative to
 * the ring's first point, so large values such as longitudes near -118 do not cancel into a spurious
 * remainder, and a remainder within AREA_TOLERANCE of the summed products' size counts as no area.
 */
function ringArea(ring) {
  const [originX, originY] = ring[0];
  let twiceArea = 0;
  let size = 0;
  ring.forEach(([x, y], index) => {
    const [nextX, nextY] = ring[(index + 1) % ring.length];
    const across = (x - originX) * (nextY - originY);
    const back = (nextX - originX) * (y - originY);
    twiceArea += across - back;
    size += Math.abs(across) + Math.abs(back);
  });
  return Math.abs(twiceArea) <= size * AREA_TOLERANCE ? 0 : Math.abs(twiceArea) / 2;
}

// A ring the backdrop can draw: well-formed points that enclose some area (a repeated closing point
// is fine). A degenerate ring, with every point the same or all on one line, even a diagonal one,
// encloses none within the tolerance and is dropped.
const isRing = (ring) => Array.isArray(ring) && ring.length > 2 && ring.every(isPoint) && ringArea(ring) > 0;

/**
 * The rings of a Polygon or MultiPolygon geometry, as arrays of [longitude, latitude] points.
 * Malformed rings, and rings that enclose no area, are dropped; any other geometry yields none.
 */
function ringsOf(geometry) {
  const coordinates = Array.isArray(geometry?.coordinates) ? geometry.coordinates : [];
  if (geometry.type === 'Polygon') return coordinates.filter(isRing);
  if (geometry.type === 'MultiPolygon') return coordinates.filter(Array.isArray).flat().filter(isRing);
  return [];
}

/** Each feature's drawable rings, leaving out features that have none. */
function outlineAreas(featureCollection) {
  const features = (featureCollection?.features ?? []).filter((feature) => isObject(feature?.geometry));
  return features.map((feature) => ringsOf(feature.geometry)).filter((rings) => rings.length);
}

/**
 * The longitude and latitude extent of a set of areas, or null when there are no points or they lie
 * on one horizontal or vertical line. Rings that enclose no area are already gone (see `isRing`).
 */
function outlineBounds(areas) {
  const points = areas.flat(2);
  if (!points.length) return null;
  const longitudes = points.map(([longitude]) => longitude);
  const latitudes = points.map(([, latitude]) => latitude);
  const bounds = {
    minLongitude: Math.min(...longitudes), maxLongitude: Math.max(...longitudes),
    minLatitude: Math.min(...latitudes), maxLatitude: Math.max(...latitudes),
  };
  const spansArea = bounds.maxLongitude > bounds.minLongitude && bounds.maxLatitude > bounds.minLatitude;
  return spansArea ? bounds : null;
}

// Backdrop units per degree of latitude, and the decimals each projected coordinate keeps.
const OUTLINE_SCALE = 1000;
const OUTLINE_DIGITS = 1;

/**
 * Projects outline areas the way the backdrop draws them: equirectangular, with longitude scaled by
 * the cosine of the middle latitude, OUTLINE_SCALE units per degree, every coordinate rounded to
 * OUTLINE_DIGITS decimals. A ring that no longer encloses any area once rounded is dropped, and so
 * is an area left with no ring. Returns `{ width, height, paths }` as the strings to draw, one path
 * per remaining area, or null when nothing drawable is left at that precision: no points, a width or
 * height that rounds to zero (as for a polygon a few metres across), or no ring with area.
 */
function projectOutline(areas) {
  const bounds = outlineBounds(areas);
  if (!bounds) return null;
  const { minLongitude, maxLongitude, minLatitude, maxLatitude } = bounds;
  const stretch = Math.cos(((maxLatitude + minLatitude) / 2) * (Math.PI / 180));
  const round = (value) => value.toFixed(OUTLINE_DIGITS);
  const width = round((maxLongitude - minLongitude) * stretch * OUTLINE_SCALE);
  const height = round((maxLatitude - minLatitude) * OUTLINE_SCALE);
  if (Number(width) <= 0 || Number(height) <= 0) return null;
  const project = ([longitude, latitude]) => [
    round((longitude - minLongitude) * stretch * OUTLINE_SCALE),
    round((maxLatitude - latitude) * OUTLINE_SCALE),
  ];
  const stillEnclosesArea = (ring) => ringArea(ring.map(([x, y]) => [Number(x), Number(y)])) > 0;
  const projectedAreas = areas
    .map((rings) => rings.map((ring) => ring.map(project)).filter(stillEnclosesArea))
    .filter((rings) => rings.length);
  if (!projectedAreas.length) return null;
  const outline = (ring) => `M${ring.map((point) => point.join(',')).join('L')}Z`;
  return { width, height, paths: projectedAreas.map((rings) => rings.map(outline).join('')) };
}

/**
 * Draws the area outlines as a decorative backdrop, strokes only, so nothing in it reads as data.
 * Does nothing when the page has no backdrop element; draws nothing when `projectOutline` finds
 * the outline too small to draw.
 */
function renderBackdrop(featureCollection) {
  const svg = byId('heroBackdrop');
  if (!svg) return;
  const projected = projectOutline(outlineAreas(featureCollection));
  if (!projected) {
    svg.replaceChildren();
    return;
  }
  svg.setAttribute('viewBox', `0 0 ${projected.width} ${projected.height}`);
  svg.setAttribute('preserveAspectRatio', 'xMidYMid slice');
  svg.replaceChildren(...projected.paths.map((d) => {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', d);
    return path;
  }));
}

/**
 * One statistic: its value, then its label and description from the content module, then any
 * breakdown items as a list.
 */
function statistic(name, value, { label, unit }, breakdown = []) {
  const term = element('dt', null, { class: 'stat-label' });
  term.append(element('span', label, { class: 'stat-name' }), element('span', unit, { class: 'stat-unit' }));
  const item = element('div', null, { class: 'stat', 'data-stat': name });
  item.append(term, element('dd', value, { class: 'stat-value' }));
  if (breakdown.length) {
    const list = element('ul', null, { class: 'stat-breakdown' });
    list.append(...breakdown.map(([part, count]) => {
      const entry = element('li');
      entry.append(element('span', part), element('span', count, { class: 'stat-breakdown-value' }));
      return entry;
    }));
    const details = element('dd', null, { class: 'stat-details' });
    details.append(list);
    item.append(details);
  }
  return item;
}

/** True for a real calendar date written as YYYY-MM-DD; "2026-02-30" and "unknown" are not. */
function isCalendarDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

/**
 * "start to end" for the shared window in metadata.json, ending at the latest valid city
 * last_date on or after the start. Without metadata, or with an invalid start or no valid end,
 * returns "Not available"; the last two also warn.
 */
function coverageRange(metadata) {
  if (!metadata) return 'Not available';
  const start = metadata.shared_window_start;
  if (!isCalendarDate(start)) {
    console.warn(`data/metadata.json has no valid shared_window_start (${describeValue(start)}); coverage is not shown`);
    return 'Not available';
  }
  // Malformed city dates are skipped; ISO dates sort in calendar order as strings.
  const ends = metadata.cities.map((city) => city?.last_date).filter(isCalendarDate).filter((end) => end >= start).sort();
  if (!ends.length) {
    console.warn(`data/metadata.json has no valid last_date on or after ${start}; coverage is not shown`);
    return 'Not available';
  }
  return `${start} to ${ends.at(-1)}`;
}

/**
 * The statistics strip: four figures. Comparable offenses is the total typed into the content
 * module, with the per-city counts as its breakdown. Cities compared and datasets described count
 * content lists; coverage comes from metadata.json. Labels and descriptions come from
 * `stats.figures` in the content module, and a figure missing either is left out.
 */
function renderStatistics(stats, datasetCount, metadata) {
  const strip = byId('statsStrip');
  if (!strip) return;
  const cityCounts = stats.cities.map((city) => [city.name, formatCount(city.offenses)]);
  const values = {
    offenses: [formatCount(stats.total), cityCounts],
    cities: [String(stats.cities.length)],
    coverage: [coverageRange(metadata)],
    datasets: [String(datasetCount)],
  };
  // A figure whose label or unit failed validation (already warned about) is left out, so no value
  // appears without saying what it counts.
  const labelled = STAT_FIGURES.filter((name) => invalidFields(stats.figures[name], REQUIRED_FIELDS.statsFigure).length === 0);
  strip.replaceChildren(...labelled.map((name) => statistic(name, values[name][0], stats.figures[name], values[name][1])));
  // The note describes the offense counts only, so it goes with that figure.
  setText('statsNote', labelled.includes('offenses') ? stats.note : null);
}

// Simple line icons for the limitation categories, drawn in a 24-unit box.
const LIMITATION_ICONS = {
  quality: 'M4 12l5 5L20 6',
  reporting: 'M6 3h9l4 4v14H6zM9 12h7M9 16h7',
  statistics: 'M4 20h16M7 16V9M12 16V5M17 16v-4',
  spatial: 'M12 21s-6-6-6-11a6 6 0 0 1 12 0c0 5-6 11-6 11zM12 10h.01',
  ethics: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z',
};

function limitationIcon(name) {
  const svg = document.createElementNS(SVG_NS,'svg');
  svg.setAttribute('class', 'limitation-icon');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const path = document.createElementNS(SVG_NS,'path');
  path.setAttribute('d', LIMITATION_ICONS[name]);
  svg.append(path);
  return svg;
}

/** Each limitation: an icon, a heading, its drafted prose and the documented items with their sources. */
function renderLimitations(limitations) {
  byId('limitationsList')?.replaceChildren(...limitations.map((limitation) => {
    const block = element('article', null, { class: 'limitation', id: `limitation-${limitation.id}` });
    const heading = element('h3');
    if (limitation.icon) heading.append(limitationIcon(limitation.icon));
    heading.append(element('span', limitation.title));
    const prose = element('div', null, { class: 'prose' });
    prose.append(...limitation.prose.map((text) => element('p', text)));
    const documented = element('ul', null, { class: 'documented-list' });
    documented.append(...limitation.documented.map((item) => {
      const entry = element('li', `${item.text} `);
      entry.append(element('span', item.source, { class: 'documented-source' }));
      return entry;
    }));
    block.append(heading, prose, element('h4', 'Documented in this project'), documented);
    return block;
  }));
}

const AFFILIATION_ROWS = [
  ['institution', 'Institution'], ['courseCode', 'Course'], ['courseTitle', 'Course title'], ['semester', 'Semester'],
  ['instructor', 'Instructor'], ['projectType', 'Project type'],
];
const AFFILIATION_LINK_LABELS = { courseWebsite: 'Course website', projectReport: 'Project report', projectVideo: 'Project video' };

/**
 * The course details and group name, and whichever optional links are given. Each goes in its own
 * target, so a page without the links container still shows the details.
 */
function renderAffiliation(affiliation, groupName) {
  const rows = [...AFFILIATION_ROWS.map(([field, label]) => [label, affiliation[field]]), ['Group', groupName]];
  byId('affiliationDetails')?.replaceChildren(...rows.filter(([, value]) => value).flatMap(([label, value]) => [
    element('dt', label), element('dd', value),
  ]));

  const container = byId('affiliationLinks');
  if (!container) return;
  const links = AFFILIATION_LINKS.filter((field) => affiliation[field]).map((field) => {
    const item = element('li');
    item.append(element('a', AFFILIATION_LINK_LABELS[field], { href: affiliation[field], rel: 'noopener' }));
    return item;
  });
  container.replaceChildren();
  if (links.length) {
    const list = element('ul', null, { class: 'affiliation-links' });
    list.append(...links);
    container.append(list);
  }
}

/**
 * Each step's row in the diagram: a step with no inputs is in row 0, and every other step sits one
 * row below its deepest input. The links must not form a loop; validateContent drops any link that would.
 */
function stepDepths(steps, links) {
  const inputs = new Map(steps.map((step) => [step.id, []]));
  for (const link of links) inputs.get(link.to).push(link.from);
  const depths = new Map();
  const depthOf = (id) => {
    if (depths.has(id)) return depths.get(id);
    const parents = inputs.get(id);
    const depth = parents.length ? 1 + Math.max(...parents.map(depthOf)) : 0;
    depths.set(id, depth);
    return depth;
  };
  for (const step of steps) depthOf(step.id);
  return depths;
}

/** A step as a button that opens the details panel; its title and short description always show. */
function stepButton(step) {
  const button = element('button', null, {
    type: 'button', class: 'method-step', id: `step-${step.id}`, 'data-step': step.id, 'data-kind': step.kind,
    'aria-expanded': 'false', 'aria-pressed': 'false', 'aria-controls': 'methodologyDetails',
  });
  button.append(element('span', step.title, { class: 'method-step-title' }), element('span', step.short, { class: 'method-step-short' }));
  return button;
}

const STEP_DETAIL_LISTS = [['technologies', 'Technologies'], ['inputs', 'Inputs'], ['outputs', 'Outputs'], ['limitations', 'Limitations']];

/**
 * The details panel's content for a step: title, full description, its non-empty lists, and a
 * button that returns focus to the step, calling `onBack`.
 */
function stepDetails(step, onBack) {
  const lists = element('dl', null, { class: 'method-detail-lists' });
  for (const [field, label] of STEP_DETAIL_LISTS) {
    if (!step[field].length) continue;
    const items = element('ul');
    items.append(...step[field].map((text) => element('li', text)));
    const definition = element('dd');
    definition.append(items);
    lists.append(element('dt', label), definition);
  }
  const back = element('button', `Back to ${step.title}`, { type: 'button', class: 'secondary method-back' });
  back.addEventListener('click', onBack);
  return [element('h3', step.title), element('p', step.description), lists, back];
}

/**
 * The top of the part of the viewport nothing covers: the bottom of the sticky section picker on
 * narrow screens, or 0 when the picker is hidden, as on wide screens.
 */
function uncoveredTop() {
  const picker = elements.sectionPicker.closest('.about-picker');
  return Math.max(0, picker?.getBoundingClientRect().bottom ?? 0);
}

// Space left between the sticky picker and a details panel scrolled up to it.
const REVEAL_GAP = 8;

/**
 * Brings an opened step's details within reach, without changing the layout. Keyboard activation
 * moves focus to the panel, so the next key acts on the details rather than on the steps after the
 * one chosen. Either way, when any of the panel lies under the sticky picker or below the viewport,
 * as when an early step is tapped in the stacked layout, the page scrolls. Both the check and the
 * destination use the picker's measured height, so a picker made taller by larger text is cleared
 * too. A panel that fits below the picker scrolls the least distance, its bottom to the viewport's
 * bottom; one that does not fit, or that sits under the picker, scrolls its top to REVEAL_GAP below
 * the picker, so its heading shows. The scroll follows the page's scroll-behavior, smooth only when
 * motion is not reduced. A pointer leaves focus on the step. A panel with no size, not laid out, is
 * left alone.
 */
function revealDetails(panel, viaKeyboard) {
  // Focusing would scroll on its own, possibly leaving the heading under the picker, so scrolling is left to the check below.
  if (viaKeyboard) panel.focus({ preventScroll: true });
  const top = uncoveredTop();
  const box = panel.getBoundingClientRect();
  const height = box.bottom - box.top;
  if (height <= 0 || (box.top >= top && box.bottom <= window.innerHeight)) return;
  const fits = height <= window.innerHeight - top - REVEAL_GAP;
  const toBottom = box.bottom - window.innerHeight;
  const toTop = box.top - (top + REVEAL_GAP);
  window.scrollBy({ top: fits && box.top >= top ? toBottom : toTop });
}

// Routed connectors run in lanes in the gutter right of every button: the first lane starts
// LANE_GAP past the rightmost button, lanes are at most LANE_SPACING apart, and the last stays
// LANE_MARGIN inside the diagram's right edge. When a link's source or target has no neighbor
// below or above, its crossing runs this far outside the button.
const LANE_GAP = 6;
const LANE_SPACING = 4;
const LANE_MARGIN = 2;
const OPEN_SIDE = 18;

/** An element's box relative to the diagram's top-left corner. */
function boxWithin(origin, node) {
  const box = node.getBoundingClientRect();
  return { left: box.left - origin.left, right: box.right - origin.left, top: box.top - origin.top, bottom: box.bottom - origin.top };
}

const overlaps = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
const centerX = (box) => (box.left + box.right) / 2;

/** Whether another step stands in the straight drop from the source's bottom center to the target's top center. */
function isBlocked(start, end, others) {
  const drop = { left: Math.min(centerX(start), centerX(end)) - 1, right: Math.max(centerX(start), centerX(end)) + 1, top: start.bottom, bottom: end.top };
  return others.some((box) => overlaps(drop, box));
}

/**
 * The clear gap, `{ top, bottom }`, that a horizontal run from `fromX` to `toX` can use just below a
 * box, or just above it with `direction` -1. Only boxes the run spans, from its start to its end,
 * can block it. Starting at the box's edge, the search steps past any of those boxes that reach
 * across, such as a taller neighbor, and the gap ends at the next one. With a wrapped row this is
 * the space between its lines, above a step centered on the second line. With nothing beyond, the
 * gap reaches 2 × OPEN_SIDE outside the box.
 */
function clearGap(box, allBoxes, direction, fromX, toX) {
  const left = Math.min(fromX, toX);
  const right = Math.max(fromX, toX);
  // Mirror "above" onto "below" so one search serves both directions.
  const flip = (other) => (direction > 0 ? other : { top: -other.bottom, bottom: -other.top });
  const spanned = allBoxes.filter((other) => other !== box && other.left < right && left < other.right).map(flip);
  const reachingAcross = (y) => spanned.find((other) => other.top < y && other.bottom > y);
  let edge = flip(box).bottom;
  let reaching = reachingAcross(edge);
  while (reaching) {
    edge = reaching.bottom;
    reaching = reachingAcross(edge);
  }
  const next = Math.min(...spanned.filter((other) => other.top >= edge).map((other) => other.top), edge + 2 * OPEN_SIDE);
  return direction > 0 ? { top: edge, bottom: next } : { top: -next, bottom: -edge };
}

/**
 * The height of every gutter route's two horizontal runs, `below` its source and `above` its target,
 * as `routes`, and of every trunk's run across the gap above its target, as `drops`, in order.
 * Each run gets its own track in its gap, shared only with runs from the same source or into the
 * same target, which already meet at that step. Tracks are spread evenly through the gap, with runs
 * leaving the step above it placed above runs entering the step below it. A stem therefore never
 * ends on, or runs along, another step's run, so two unrelated connectors can never look joined:
 * in the stacked layout, Reference lookups' runs stay above City crime data's run into Clean.
 */
function runHeights(routes, drops = []) {
  // Every leaving run claims its track before any entering run, so leaving runs come first in a gap.
  const heights = spreadInGaps([
    ...routes.map((route) => ({ gap: route.below, owner: `from:${route.link.from}` })),
    ...drops.map(({ link, gap }) => ({ gap, owner: `from:${link.from}` })),
    ...routes.map((route) => ({ gap: route.above, owner: `to:${route.link.to}` })),
  ]);
  const entering = routes.length + drops.length;
  return {
    routes: routes.map((route, index) => ({ below: heights[index], above: heights[entering + index] })),
    drops: heights.slice(routes.length, entering),
  };
}

/**
 * The height of each claimed run, `{ gap, owner }`: every owner gets its own track in a gap, spread
 * evenly through it in the order owners first claim it. Runs with one owner share a track.
 */
function spreadInGaps(claims) {
  const gaps = new Map();
  const keys = claims.map(({ gap, owner }) => {
    const key = `${gap.top.toFixed(1)}:${gap.bottom.toFixed(1)}`;
    if (!gaps.has(key)) gaps.set(key, []);
    const owners = gaps.get(key);
    if (!owners.includes(owner)) owners.push(owner);
    return key;
  });
  return claims.map(({ gap, owner }, index) => {
    const owners = gaps.get(keys[index]);
    return gap.top + ((owners.indexOf(owner) + 1) / (owners.length + 1)) * (gap.bottom - gap.top);
  });
}

/**
 * The path for one link. When no other step stands in the straight drop from the source's bottom
 * center to the target's top center (`lane` null), it is a curve between them, as for Clean to
 * Standardize in either layout. A blocked link, one that would skip past another step, such as
 * Clean to Check past Standardize, or a source to a step below its stacked siblings in the narrow
 * layout, goes down to its run `below` the source, across to its own lane in the gutter, down the
 * lane, across its run `above` the target, and down into the target. Runs lie in clear gaps (see
 * `clearGap` and `runHeights`) and every vertical part is in the gutter or between a button and its
 * gap, so no part of it passes behind another step.
 */
function connectorPath(start, end, lane, below, above) {
  const at = (value) => value.toFixed(1);
  const startX = centerX(start);
  const endX = centerX(end);
  if (lane === null) {
    const middle = at((start.bottom + end.top) / 2);
    return `M${at(startX)},${at(start.bottom)}C${at(startX)},${middle} ${at(endX)},${middle} ${at(endX)},${at(end.top)}`;
  }
  return `M${at(startX)},${at(start.bottom)}V${at(below)}H${at(lane)}V${at(above)}H${at(endX)}V${at(end.top)}`;
}

// Rows side by side (wide screens): a link that cannot curve straight down follows a trunk through the
// open space under its source and turns into its target's side, or into the gap above its target when
// the side is blocked. Links between steps of one column loop just beside it.
const ROUTE_CLEARANCE = 16; // a trunk keeps this far from every step it passes
const LANE_SEPARATION = 12; // and this far from other sources' trunks and loops, as loops do from the column
const TRUNK_STEP = 4; // trunk positions tried, outward from the source's center
const SIDE_INSET = 10; // trunks, exits and entries keep this far inside a step's edges
const MAX_LOOPS = 6; // loops tried on each side of a column
const ARROW_SIZE = 7;

const inflate = (box, dx, dy = dx) => ({ left: box.left - dx, right: box.right + dx, top: box.top - dy, bottom: box.bottom + dy });
/** A straight run from (x1, y1) to (x2, y2), as the box around it. */
const runBox = (x1, y1, x2, y2) => ({ left: Math.min(x1, x2), right: Math.max(x1, x2), top: Math.min(y1, y2), bottom: Math.max(y1, y2) });
const hitsAny = (run, boxes, dx, dy = dx) => boxes.some((box) => overlaps(run, inflate(box, dx, dy)));
const sharesColumn = (a, b) => a.left < b.right && b.left < a.right;

/** Whether every step sits in one column, as in the stacked narrow layout. */
function isStacked(allBoxes) {
  const [first] = allBoxes;
  return allBoxes.every((box) => Math.abs(box.left - first.left) < 1 && Math.abs(box.right - first.right) < 1);
}

/**
 * Whether a link needs a route rather than a curve: another step stands in its straight drop, or the
 * drop passes within ROUTE_CLEARANCE beside one, as a long drop down the side of the pipeline would.
 */
function needsRoute(start, end, others) {
  const drop = runBox(centerX(start), start.bottom, centerX(end), end.top);
  return isBlocked(start, end, others) || hitsAny(drop, others, ROUTE_CLEARANCE, 0);
}

/** `count` heights spread evenly down a step's side, SIDE_INSET clear of its corners. */
function sideSlots(box, count) {
  const span = box.bottom - box.top - 2 * SIDE_INSET;
  return Array.from({ length: count }, (_, index) => box.top + SIDE_INSET + ((index + 1) / (count + 1)) * span);
}

/**
 * Routes for the blocked links of a wide layout, as a Map from link to plan: a `loop` beside a shared
 * column at `x` on `side`, or a `trunk` at `x` under the source that enters its target's `side`, or
 * drops in from `gap` above it. Links that no trunk position could serve, such as Clean to Check
 * with Standardize below all of Clean, loop first, shortest nearest the column, each on the side with
 * fewer loops beside it. Each source then
 * takes the trunk position, from its center outward, that serves the most of its links while
 * keeping clear of every step and of the lanes already placed. Links still without a route try a
 * loop; any left over are not in the Map, for the gutter to take.
 */
function planWideRoutes(routed, boxes, allBoxes, width) {
  const lanes = [];
  const laneFree = (x, top, bottom, owner) => lanes.every((lane) => lane.owner === owner
    || Math.abs(lane.x - x) >= LANE_SEPARATION || lane.bottom <= top || bottom <= lane.top);
  const plans = new Map();
  const othersOf = (...own) => allBoxes.filter((box) => !own.includes(box));
  // Trunk positions under a source, from its center outward, alternating right and left, inside its edges.
  const trunkPositions = (start) => {
    const reach = (start.right - start.left) / 2 - SIDE_INSET;
    const offsets = [0];
    for (let step = TRUNK_STEP; step <= reach; step += TRUNK_STEP) offsets.push(step, -step);
    return offsets.map((offset) => centerX(start) + offset);
  };
  const trunkClear = (x, start, bottom, owner) => !hitsAny(runBox(x, start.bottom, x, bottom), othersOf(start), ROUTE_CLEARANCE, 0)
    && laneFree(x, start.bottom, bottom, owner);

  const placeLoop = (link) => {
    const start = boxes.get(link.from);
    const end = boxes.get(link.to);
    const owner = `link:${link.from}>${link.to}`;
    const column = othersOf(start, end).filter((box) => box.top >= start.bottom && box.bottom <= end.top && sharesColumn(box, start));
    const clear = ({ side, x }) => {
      const sideX = (box) => (side === 'left' ? box.left : box.right);
      const lane = runBox(x, start.top, x, end.bottom);
      const exit = runBox(sideX(start), start.top + SIDE_INSET, x, start.bottom - SIDE_INSET);
      const entry = runBox(x, end.top + SIDE_INSET, sideX(end), end.bottom - SIDE_INSET);
      return x >= 0 && x <= width && [lane, exit, entry].every((part) => !hitsAny(part, othersOf(start, end), SIDE_INSET / 2))
        && laneFree(x, start.top, end.bottom, owner);
    };
    // The side with fewer loops beside this stretch of the column goes first, so loops share the two sides.
    const loopsOn = (side) => lanes.filter((lane) => lane.owner.startsWith('link:') && lane.top < end.bottom && start.top < lane.bottom
      && (side === 'left' ? lane.x < centerX(start) : lane.x > centerX(start))).length;
    const sides = loopsOn('right') < loopsOn('left') ? ['right', 'left'] : ['left', 'right'];
    for (const side of sides) {
      const edge = side === 'left'
        ? Math.min(start.left, end.left, ...column.map((box) => box.left))
        : Math.max(start.right, end.right, ...column.map((box) => box.right));
      for (let index = 1; index <= MAX_LOOPS; index += 1) {
        const x = edge + (side === 'left' ? -index : index) * LANE_SEPARATION;
        if (!clear({ side, x })) continue;
        lanes.push({ x, top: start.top, bottom: end.bottom, owner });
        plans.set(link, { kind: 'loop', side, x });
        return;
      }
    }
  };

  const walledIn = (link) => {
    const start = boxes.get(link.from);
    const between = othersOf(start, boxes.get(link.to)).filter((box) => box.top >= start.bottom && box.bottom <= boxes.get(link.to).top);
    return trunkPositions(start).every((x) => hitsAny(runBox(x, start.bottom, x, boxes.get(link.to).top), between, ROUTE_CLEARANCE, 0));
  };
  const span = (link) => boxes.get(link.to).bottom - boxes.get(link.from).top;
  routed.filter(walledIn).sort((a, b) => span(a) - span(b)).forEach(placeLoop);

  const bySource = new Map();
  for (const link of routed.filter((candidate) => !plans.has(candidate))) {
    if (!bySource.has(link.from)) bySource.set(link.from, []);
    bySource.get(link.from).push(link);
  }
  for (const [from, sourceLinks] of bySource) {
    const start = boxes.get(from);
    const owner = `from:${from}`;
    const legFor = (x, link) => {
      const end = boxes.get(link.to);
      const side = end.left - x >= ROUTE_CLEARANCE ? 'left' : x - end.right >= ROUTE_CLEARANCE ? 'right' : null;
      const band = side && runBox(x, end.top + SIDE_INSET, side === 'left' ? end.left : end.right, end.bottom - SIDE_INSET);
      let leg = null;
      if (side && !hitsAny(band, othersOf(start, end), SIDE_INSET / 2)) {
        leg = { kind: 'trunk', x, side, bottom: end.bottom };
      } else {
        const gap = clearGap(end, allBoxes, -1, x, centerX(end));
        if (gap.top >= start.bottom && gap.bottom - gap.top >= SIDE_INSET) leg = { kind: 'trunk', x, gap, bottom: gap.bottom };
      }
      return leg && trunkClear(x, start, leg.bottom, owner) ? leg : null;
    };
    let best = null;
    for (const x of trunkPositions(start)) {
      const legs = sourceLinks.map((link) => legFor(x, link));
      const served = legs.filter(Boolean).length;
      if (served > (best?.served ?? 0)) best = { x, legs, served };
      if (served === sourceLinks.length) break;
    }
    if (!best) continue;
    const bottom = Math.max(...best.legs.filter(Boolean).map((leg) => leg.bottom));
    lanes.push({ x: best.x, top: start.bottom, bottom, owner });
    sourceLinks.forEach((link, index) => {
      if (best.legs[index]) plans.set(link, best.legs[index]);
    });
  }

  routed.filter((link) => !plans.has(link) && sharesColumn(boxes.get(link.from), boxes.get(link.to))).forEach(placeLoop);
  return plans;
}

/**
 * The points of every planned path. Each side entry and loop exit gets its own height on its side of
 * its step: entries above exits, entries nearest their lane highest, and exits farthest from theirs
 * highest, so the runs on one side never cross each other's lanes. A drop from above runs at its
 * height in `dropHeights`.
 */
function wideRoutePoints(plans, boxes, dropHeights) {
  const sideOf = (box, side) => (side === 'left' ? box.left : box.right);
  const slots = new Map();
  const claim = (key, entry) => {
    if (!slots.has(key)) slots.set(key, []);
    slots.get(key).push(entry);
  };
  for (const [link, plan] of plans) {
    if (!plan.side) continue;
    const name = `${link.from}>${link.to}`;
    claim(`${link.to}:${plan.side}`, { key: `in:${name}`, order: [0, Math.abs(plan.x - sideOf(boxes.get(link.to), plan.side))] });
    if (plan.kind === 'loop') claim(`${link.from}:${plan.side}`, { key: `out:${name}`, order: [1, -Math.abs(plan.x - sideOf(boxes.get(link.from), plan.side))] });
  }
  const heights = new Map();
  for (const [key, entries] of slots) {
    const [id] = key.split(':');
    entries.sort((a, b) => a.order[0] - b.order[0] || a.order[1] - b.order[1]);
    sideSlots(boxes.get(id), entries.length).forEach((y, index) => heights.set(entries[index].key, y));
  }
  return new Map([...plans].map(([link, plan]) => {
    const start = boxes.get(link.from);
    const end = boxes.get(link.to);
    const name = `${link.from}>${link.to}`;
    if (plan.kind === 'loop') {
      const exitY = heights.get(`out:${name}`);
      const entryY = heights.get(`in:${name}`);
      return [link, [[sideOf(start, plan.side), exitY], [plan.x, exitY], [plan.x, entryY], [sideOf(end, plan.side), entryY]]];
    }
    if (plan.side) return [link, [[plan.x, start.bottom], [plan.x, heights.get(`in:${name}`)], [sideOf(end, plan.side), heights.get(`in:${name}`)]]];
    const runY = dropHeights.get(link);
    return [link, [[plan.x, start.bottom], [plan.x, runY], [centerX(end), runY], [centerX(end), end.top]]];
  }));
}

/** A path through axis-aligned points, as M, H and V commands. */
function polylinePath(points) {
  const at = (value) => value.toFixed(1);
  const [[x0, y0], ...rest] = points;
  let d = `M${at(x0)},${at(y0)}`;
  let [x, y] = [x0, y0];
  for (const [nextX, nextY] of rest) {
    if (nextX !== x) d += `H${at(nextX)}`;
    if (nextY !== y) d += `V${at(nextY)}`;
    [x, y] = [nextX, nextY];
  }
  return d;
}

/** The arrowheads at the end of every connector: one for the resting color, one for the open step's. */
function arrowMarkers() {
  const defs = document.createElementNS(SVG_NS, 'defs');
  for (const id of ['method-arrow', 'method-arrow-active']) {
    const marker = document.createElementNS(SVG_NS, 'marker');
    const attributes = {
      id, class: id, viewBox: '0 0 10 10', refX: '10', refY: '5', markerUnits: 'userSpaceOnUse',
      markerWidth: String(ARROW_SIZE), markerHeight: String(ARROW_SIZE), orient: 'auto',
    };
    for (const [name, value] of Object.entries(attributes)) marker.setAttribute(name, value);
    const head = document.createElementNS(SVG_NS, 'polygon');
    head.setAttribute('points', '0,0 10,5 0,10');
    marker.append(head);
    defs.append(marker);
  }
  return defs;
}

/**
 * Draws one path per link over the diagram from the buttons' measured boxes, each ending in an
 * arrowhead. Rows side by side route their blocked links through the open space (see
 * `planWideRoutes`). The stacked layout, and any link that finds no such route, gets its own lane in
 * the gutter between the rightmost button and the diagram's right edge, packed so every lane stays
 * inside the diagram, with runs from `runHeights`. Rerun whenever the boxes may have moved.
 */
function drawConnectors(diagram, svg, links, buttons) {
  const origin = diagram.getBoundingClientRect();
  svg.setAttribute('viewBox', `0 0 ${Math.max(1, origin.width)} ${Math.max(1, origin.height)}`);
  const boxes = new Map([...buttons].map(([id, button]) => [id, boxWithin(origin, button)]));
  const allBoxes = [...boxes.values()];
  const others = (from, to) => [...boxes].filter(([id]) => id !== from && id !== to).map(([, box]) => box);
  const stacked = isStacked(allBoxes);
  const blocked = links.filter(({ from, to }) => (stacked ? isBlocked : needsRoute)(boxes.get(from), boxes.get(to), others(from, to)));
  const plans = stacked ? new Map() : planWideRoutes(blocked, boxes, allBoxes, origin.width);
  const routed = blocked.filter((link) => !plans.has(link));

  const firstLane = Math.max(0, ...allBoxes.map((box) => box.right)) + LANE_GAP;
  const lastLane = Math.max(firstLane, origin.width - LANE_MARGIN);
  const spacing = routed.length > 1 ? Math.min(LANE_SPACING, (lastLane - firstLane) / (routed.length - 1)) : 0;
  const routes = routed.map((link, index) => {
    const start = boxes.get(link.from);
    const end = boxes.get(link.to);
    const lane = firstLane + index * spacing;
    return { link, lane, below: clearGap(start, allBoxes, 1, centerX(start), lane), above: clearGap(end, allBoxes, -1, lane, centerX(end)) };
  });
  // Gutter runs and trunk drops share the gaps, so they take their tracks together.
  const drops = [...plans].filter(([, plan]) => plan.gap).map(([link, plan]) => ({ link, gap: plan.gap }));
  const tracks = runHeights(routes, drops);
  const heights = tracks.routes;
  const wide = wideRoutePoints(plans, boxes, new Map(drops.map(({ link }, index) => [link, tracks.drops[index]])));

  svg.replaceChildren(arrowMarkers(), ...links.map((link) => {
    const index = routed.indexOf(link);
    const route = routes[index];
    const path = document.createElementNS(SVG_NS, 'path');
    let d = connectorPath(boxes.get(link.from), boxes.get(link.to), null);
    if (wide.has(link)) d = polylinePath(wide.get(link));
    if (route) d = connectorPath(boxes.get(link.from), boxes.get(link.to), route.lane, heights[index].below, heights[index].above);
    path.setAttribute('d', d);
    path.setAttribute('marker-end', 'url(#method-arrow)');
    path.dataset.from = link.from;
    path.dataset.to = link.to;
    return path;
  }));
}

// Redraws the current diagram's connectors; replaced whenever the diagram is rendered. A window
// resize, a change in any step's size (as when web fonts load and text rewraps) and font loading
// itself all redraw.
let redrawConnectors = () => {};
let layoutObserver = null;
window.addEventListener('resize', () => redrawConnectors());

/**
 * The methodology diagram: steps laid out in rows by depth, connectors drawn over them, and one
 * details panel below. Each step is a native button, so a click, Enter or Space activates it once
 * and opens its details, or closes them when they are already open. Opening a step brings the
 * details within reach (see `revealDetails`), and their back button returns focus to the step. Only
 * one step is open at a time, marked with aria-pressed and aria-expanded, and its connectors stay
 * highlighted through redraws.
 */
// What each step kind's stripe color stands for, in the legend's order.
const STEP_KIND_LABELS = [
  ['source', 'Source data'], ['pipeline', 'crime-pipeline step'], ['exploratory', 'Exploratory notebooks'], ['dashboard', 'Dashboard tab'],
];

/** The legend of step colors: one entry for each kind the diagram uses. */
function renderLegend(steps) {
  const legend = byId('methodologyLegend');
  if (!legend) return;
  const used = new Set(steps.map((step) => step.kind));
  legend.replaceChildren(...STEP_KIND_LABELS.filter(([kind]) => used.has(kind)).map(([kind, label]) => element('li', label, { 'data-kind': kind })));
}

function renderMethodology(methodology) {
  renderLegend(methodology.steps);
  const diagram = byId('methodologyDiagram');
  const panel = byId('methodologyDetails');
  if (!diagram || !panel) return;
  const { steps, links } = methodology;
  const depths = stepDepths(steps, links);
  const buttons = new Map(steps.map((step) => [step.id, stepButton(step)]));

  const connectors = document.createElementNS(SVG_NS, 'svg');
  connectors.setAttribute('class', 'method-connectors');
  connectors.setAttribute('aria-hidden', 'true');
  connectors.setAttribute('focusable', 'false');
  const rows = element('ol', null, { class: 'method-rows' });
  for (const depth of [...new Set(depths.values())].sort((a, b) => a - b)) {
    const row = element('li', null, { class: 'method-row', 'data-depth': String(depth) });
    row.append(...steps.filter((step) => depths.get(step.id) === depth).map((step) => buttons.get(step.id)));
    rows.append(row);
  }
  diagram.replaceChildren(connectors, rows);
  panel.replaceChildren();

  let openId = null;
  const highlight = () => {
    for (const path of connectors.querySelectorAll('path')) {
      const active = openId !== null && (path.dataset.from === openId || path.dataset.to === openId);
      path.classList.toggle('is-active', active);
      path.setAttribute('marker-end', active ? 'url(#method-arrow-active)' : 'url(#method-arrow)');
    }
  };
  const toggleStep = (id, viaKeyboard) => {
    openId = openId === id ? null : id;
    for (const [stepId, button] of buttons) {
      button.setAttribute('aria-pressed', String(stepId === openId));
      button.setAttribute('aria-expanded', String(stepId === openId));
    }
    highlight();
    const backToStep = () => buttons.get(id).focus();
    panel.replaceChildren(...(openId ? stepDetails(steps.find((step) => step.id === openId), backToStep) : []));
    // The panel keeps one height and scrolls, so a newly opened step starts at its heading.
    panel.scrollTop = 0;
    if (openId) revealDetails(panel, viaKeyboard);
  };
  // Buttons fire click for pointer input and for Enter or Space, so one handler covers all three.
  // A click from Enter or Space has no pointer press behind it, so its detail is 0.
  rows.addEventListener('click', (event) => {
    const button = event.target.closest('.method-step');
    if (button) toggleStep(button.dataset.step, event.detail === 0);
  });

  redrawConnectors = () => {
    drawConnectors(diagram, connectors, links, buttons);
    highlight();
  };
  redrawConnectors();

  // The connectors sit over the rows in an absolutely placed SVG, so redrawing them cannot resize
  // what is observed.
  layoutObserver?.disconnect();
  layoutObserver = null;
  if ('ResizeObserver' in window) {
    layoutObserver = new window.ResizeObserver(() => redrawConnectors());
    layoutObserver.observe(rows);
    for (const button of buttons.values()) layoutObserver.observe(button);
  }
}

const DATASET_GROUPS = [['original', 'Original sources'], ['reference', 'Reference sources'], ['project', 'Project-built datasets']];
const DATASET_FIELDS = [
  ['description', 'Description'], ['provider', 'Provider'], ['sourceStatus', 'Source status'], ['url', 'Source'],
  ['geographicCoverage', 'Geographic coverage'], ['timeCoverage', 'Time coverage'], ['records', 'Records'],
  ['size', 'Size'], ['format', 'Format'], ['updateFrequency', 'Update frequency'], ['variables', 'Variables'],
  ['usage', 'How the project uses it'], ['processing', 'Processing'], ['limitations', 'Known limitations'],
  ['license', 'License or attribution'],
];

/** A dataset field as a definition value: a link, a formatted count, a list or plain text; null when empty. */
function datasetValue(dataset, field) {
  const value = dataset[field];
  if (value == null || value === '' || (Array.isArray(value) && !value.length)) return null;
  if (field === 'url') return element('a', value, { href: value, rel: 'noopener' });
  if (field === 'records') return element('span', [formatCount(value), dataset.recordsLabel].filter(Boolean).join(' '));
  if (Array.isArray(value)) {
    const list = element('ul');
    list.append(...value.map((text) => element('li', text)));
    return list;
  }
  return element('span', String(value));
}

/** A dataset as a closed, native disclosure: the summary line, then every field that has a value. */
function datasetCard(dataset) {
  const card = element('details', null, { class: 'dataset-card', id: `dataset-${dataset.id}` });
  const summary = element('summary');
  summary.append(element('span', dataset.name, { class: 'dataset-name' }), element('span', dataset.provider, { class: 'dataset-provider' }));
  summary.append(element('span', dataset.description, { class: 'dataset-summary' }));
  const coverage = [dataset.geographicCoverage, dataset.timeCoverage].filter(Boolean).join(' · ');
  if (coverage) summary.append(element('span', coverage, { class: 'dataset-coverage' }));
  const records = datasetValue(dataset, 'records');
  if (records) summary.append(element('span', records.textContent, { class: 'dataset-records' }));

  const fields = element('dl', null, { class: 'dataset-fields' });
  for (const [field, label] of DATASET_FIELDS) {
    const value = datasetValue(dataset, field);
    if (!value) continue;
    const definition = element('dd');
    definition.append(value);
    fields.append(element('dt', label), definition);
  }
  const body = element('div', null, { class: 'dataset-body' });
  body.append(fields);
  card.append(summary, body);
  return card;
}

/** Dataset cards in their groups, in a fixed group order; any other group goes last. */
function renderDatasets(datasets) {
  const container = byId('datasetGroups');
  if (!container) return;
  const known = DATASET_GROUPS.map(([key]) => key);
  const groups = [...DATASET_GROUPS, ['other', 'Other datasets']].map(([key, label]) => [
    label, datasets.filter((dataset) => (key === 'other' ? !known.includes(dataset.group) : dataset.group === key)),
  ]);
  container.replaceChildren(...groups.filter(([, members]) => members.length).map(([label, members]) => {
    const group = element('div', null, { class: 'dataset-group' });
    group.append(element('h3', label), ...members.map(datasetCard));
    return group;
  }));
}

/** Up to three initials from a name, such as "M1" for "Member 1", for the badge shown without a photo. */
const initialsOf = (name) => name.split(/\s+/).filter(Boolean).map((word) => word[0]).join('').toUpperCase().slice(0, 3);

function pillList(items, label) {
  const list = element('ul', null, { class: 'pill-list', 'aria-label': label });
  list.append(...items.map((text) => element('li', text, { class: 'pill' })));
  return list;
}

/** A team member's card. Optional fields leave nothing behind, and no height is fixed. */
function personnelCard(member) {
  const card = element('article', null, { class: 'personnel-card', id: `person-${member.id}` });
  const avatar = element('div', null, { class: 'personnel-avatar' });
  if (member.profileImage) avatar.append(element('img', null, { src: member.profileImage, alt: '' }));
  else avatar.append(element('span', initialsOf(member.fullName), { class: 'avatar-initials', 'aria-hidden': 'true' }));
  card.append(avatar, element('h3', member.fullName));
  if (member.academicProgram) card.append(element('p', member.academicProgram, { class: 'personnel-program' }));
  card.append(element('p', member.primaryRole, { class: 'personnel-role' }));
  if (member.secondaryResponsibilities.length) card.append(pillList(member.secondaryResponsibilities, 'Also responsible for'));
  card.append(element('p', member.biography, { class: 'personnel-bio' }));
  const contributions = element('div', null, { class: 'personnel-contributions' });
  contributions.append(element('h4', 'Contributions'), element('p', member.contributions));
  card.append(contributions);
  if (member.socialLinks.length) {
    const links = element('ul', null, { class: 'personnel-links' });
    links.append(...member.socialLinks.map((link) => {
      const item = element('li');
      item.append(element('a', link.label, { href: link.url, rel: 'noopener' }));
      return item;
    }));
    card.append(links);
  }
  return card;
}

/** The personnel grid, then the responsibilities the whole team shares. */
function renderPersonnel(personnel, sharedResponsibilities) {
  byId('personnelGrid')?.replaceChildren(...personnel.map(personnelCard));
  const shared = byId('sharedResponsibilities');
  if (!shared) return;
  shared.replaceChildren();
  if (sharedResponsibilities.length) {
    shared.append(element('h3', 'Shared responsibilities'), pillList(sharedResponsibilities, 'Shared responsibilities'));
  }
}

/**
 * Renders every section from validated content: the hero, the statistics strip and its note, the
 * narratives, the methodology diagram and its details panel, the dataset cards, the limitations,
 * the personnel grid and the affiliation. The optional fetched assets fill in the coverage dates
 * (`metadata`) and the hero backdrop (`lapdDivisions`); either may be null. Sections that
 * validation removed are skipped. Rendering is idempotent, so it can run again on the same page
 * with other content.
 */
export function renderPage(valid, { metadata = null, lapdDivisions = null } = {}) {
  renderHero(valid.project, valid.affiliation);
  renderBackdrop(lapdDivisions);
  renderStatistics(valid.stats, valid.datasets.length, metadata);
  fillParagraphs('introductionText', valid.narratives.introduction);
  fillParagraphs('motivationText', valid.narratives.motivation);
  fillItems('objectivesList', valid.narratives.objectives);
  fillItems('researchQuestionsList', valid.narratives.researchQuestions);
  fillParagraphs('methodologyText', valid.narratives.methodologyOverview);
  renderMethodology(valid.methodology);
  renderDatasets(valid.datasets);
  renderLimitations(valid.limitations);
  renderPersonnel(valid.personnel, valid.sharedResponsibilities);
  renderAffiliation(valid.affiliation, valid.project.groupName);
  fillParagraphs('acknowledgmentsText', valid.narratives.acknowledgments);
}

async function init() {
  setTheme('dark');
  elements.themeToggle.addEventListener('click', () => {
    setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
  });

  const { content: valid, sectionIds, problems } = validateContent(content, shellSections.map((section) => section.id));
  for (const { message } of problems) console.warn(message);
  setUpNavigation(sectionIds);

  // The text renders at once. The coverage dates and the backdrop each follow when their own file
  // arrives, so one unusable file never holds back the other.
  renderPage(valid);
  // Web fonts can change the steps' sizes after this first layout; redraw the connectors when they load.
  document.fonts?.ready?.then(() => redrawConnectors());
  const assets = [
    fetchData('metadata.json', isMetadata).then((metadata) => renderStatistics(valid.stats, valid.datasets.length, metadata)),
    fetchData('lapd_divisions.geojson', hasUsableOutline).then(renderBackdrop),
  ];
  for (const result of await Promise.allSettled(assets)) {
    if (result.status === 'rejected') console.warn(`A data file could not be shown (${result.reason})`);
  }
}

/**
 * Resolves once the page has rendered, including the fetched coverage dates and backdrop. It
 * resolves even when a data file is missing or unusable; those parts keep their fallback.
 */
export const ready = init();
