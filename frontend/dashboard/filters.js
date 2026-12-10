// The shared filter bar. Every tab reads `filters` when it renders.

import { resetButton } from '../shared/controls.js';
import { addDays } from '../shared/data.js';
import { formatDate, joinNames, themeColors } from '../shared/display.js';
import { createPills } from './pills.js';

/**
 * cities: selected city codes, in metadata order
 * categories: picked crime categories, in display order; never empty, and never Non-Crime
 * start / end: ISO dates, inclusive
 * measure: 'count' or 'rate' (offenses per 100,000 residents)
 */
export const filters = { cities: [], categories: [], start: '', end: '', measure: 'count' };

// LA's records before its 2024 NIBRS switch leave out most offenses without a victim, so these
// groups undercount for LA.
export const UNRELIABLE_LA_GROUPS = ['Society', 'Other'];

const elements = Object.fromEntries([
  'cityToggles', 'groupPills', 'categoryPills', 'rangePills', 'startDate', 'endDate',
  'measurePills', 'measureLockNote', 'filterNote', 'filterNoteShort', 'categoryToggle', 'categorySummary',
].map((id) => [id, document.getElementById(id)]));

/**
 * The four settings of the filter bar, in the order the bar shows them. Each counts once toward the
 * number of changed filters, however many clicks it took and however many values it holds:
 * - cities: any city switched off
 * - measure: per 100,000 residents in place of the count
 * - dates: a range other than all the data, whether from a preset or the two date fields
 * - crimes: anything short of every crime, whether picked by group or by category
 */
export const FILTER_SETTINGS = ['cities', 'measure', 'dates', 'crimes'];

/** The categories a user can pick, in display order: every category except Non-Crime. */
function crimeCategories(data) {
  return data.categories.filter((category) => category.group !== 'Non-Crime');
}

/** The crime groups in display order, without Non-Crime. */
function crimeGroups(data) {
  return [...new Set(crimeCategories(data).map((category) => category.group))];
}

function categoriesOf(data, group) {
  return crimeCategories(data).filter((category) => category.group === group).map((category) => category.category);
}

/** True when a row with this shared category is picked. */
export function categoryMatches(data, category) {
  return filters.categories.includes(category);
}

/** True when any category of this crime group is picked. Group-level rows can't narrow to one category. */
export function groupMatches(data, group) {
  return filters.categories.some((category) => data.groupOf[category] === group);
}

/** True when every pickable category is picked, which the All pill shows. */
export function allPicked(data) {
  return filters.categories.length === crimeCategories(data).length;
}

/**
 * The selection as items: one item per fully picked group, then one per category picked from
 * a partly picked group. Each item is { kind: 'group' | 'category', name, group, categories }.
 * With everything picked there is one item per group.
 */
export function selectionItems(data) {
  const groupItems = [];
  const categoryItems = [];
  for (const group of crimeGroups(data)) {
    const categories = categoriesOf(data, group);
    const picked = categories.filter((category) => filters.categories.includes(category));
    if (picked.length === categories.length) {
      groupItems.push({ kind: 'group', name: group, group, categories });
    } else {
      categoryItems.push(...picked.map((category) => ({ kind: 'category', name: category, group, categories: [category] })));
    }
  }
  return [...groupItems, ...categoryItems];
}

/** The groups LA undercounts that have a picked category, for the LA warnings. */
export function unreliableGroupsPicked(data) {
  return UNRELIABLE_LA_GROUPS.filter((group) => groupMatches(data, group));
}

/**
 * The picked crimes as a short phrase: whole groups first, then categories from partly picked
 * groups, joined with " + ". Past three items the categories collapse to a count, for example
 * "Violent + 4 categories". Everything picked reads "All crime groups".
 */
export function describeCrimes(data) {
  if (allPicked(data)) return 'All crime groups';
  const items = selectionItems(data);
  const groups = items.filter((item) => item.kind === 'group').map((item) => item.name);
  const categories = items.filter((item) => item.kind === 'category').map((item) => item.name);
  if (items.length <= 3) return [...groups, ...categories].join(' + ');
  const summary = `${categories.length} ${categories.length === 1 ? 'category' : 'categories'}`;
  return [...groups, ...(categories.length ? [summary] : [])].join(' + ');
}

/** Date presets: all data, the last 365 and 90 days, and each calendar year in the data. */
function datePresets(first, last) {
  const presets = [
    { value: 'all', label: 'All data', start: first, end: last },
    { value: 'last-365', label: 'Last 12 months', start: addDays(last, -364), end: last },
    { value: 'last-90', label: 'Last 90 days', start: addDays(last, -89), end: last },
  ];
  for (let year = Number(first.slice(0, 4)); year <= Number(last.slice(0, 4)); year += 1) {
    const end = `${year}-12-31` < last ? `${year}-12-31` : last;
    presets.push({ value: String(year), label: end === last ? `${year} to date` : String(year), start: `${year}-01-01`, end });
  }
  return presets.map((preset) => ({ ...preset, start: preset.start < first ? first : preset.start }));
}

let groupPills = null;
let categoryPills = null;
let rangePills = null;
// Set by setUpFilterBar: the defaults, and the functions that change the filters from outside the bar.
let defaults = null;
let controls = null;

/** The filter settings that differ from their defaults, as names from FILTER_SETTINGS. */
export function changedFilters() {
  if (!defaults) return [];
  const changed = {
    cities: filters.cities.length !== defaults.cities.length,
    measure: filters.measure !== defaults.measure,
    dates: filters.start !== defaults.start || filters.end !== defaults.end,
    crimes: filters.categories.length !== defaults.categories.length,
  };
  return FILTER_SETTINGS.filter((setting) => changed[setting]);
}

/**
 * Puts one filter setting back to its default, or all four with no argument, and redraws. Nothing
 * outside the filter bar changes: each tab's own controls, a chart's zoom and whether the bar is
 * open stay as they are.
 */
export function resetFilters(setting = null) {
  const settings = setting ? [setting] : FILTER_SETTINGS;
  const values = {};
  if (settings.includes('cities')) values.cities = defaults.cities;
  if (settings.includes('measure')) values.measure = defaults.measure;
  if (settings.includes('dates')) Object.assign(values, { start: defaults.start, end: defaults.end });
  if (settings.includes('crimes')) values.categories = defaults.categories;
  setFilters(values);
}

/**
 * Sets filters from outside the bar, as a link into the dashboard does, repaints the bar and redraws.
 * `values` holds any of cities, categories, start, end and measure, already checked against the data
 * (see link.js); what it leaves out stays as it is.
 */
export function setFilters(values) {
  controls.set(values);
}

/**
 * Shows the Measure switch as fixed on one value while a tab that cannot use the other is open, with
 * `reason` beside it, and hands the switch back with no arguments. The reader's own choice is kept
 * in `filters.measure` the whole time, so every other tab still draws with it and the switch shows
 * it again on leaving.
 */
export function lockMeasure(measure = null, reason = '') {
  controls?.lockMeasure(measure, reason);
}

/** Stores the picked categories in display order and repaints the group and category pills. */
function setCategories(data, picked) {
  const wanted = new Set(picked);
  filters.categories = crimeCategories(data).map((category) => category.category).filter((name) => wanted.has(name));
  const whole = crimeGroups(data).filter((group) => categoriesOf(data, group).every((name) => wanted.has(name)));
  const partial = crimeGroups(data).filter((group) => !whole.includes(group) && groupMatches(data, group));
  groupPills.select({ pressed: allPicked(data) ? ['', ...whole] : whole, mixed: partial });
  categoryPills.select({ pressed: filters.categories });
}

/**
 * The selection after a group pill is clicked. From All, the click narrows to that group;
 * otherwise it turns the whole group on, or off when all of it is already on.
 * Returns null when the click would leave nothing picked.
 */
function afterGroupClick(data, group) {
  if (group === '') return crimeCategories(data).map((category) => category.category);
  const categories = categoriesOf(data, group);
  if (allPicked(data)) return categories;
  const picked = new Set(filters.categories);
  if (categories.every((name) => picked.has(name))) {
    const remaining = filters.categories.filter((name) => !categories.includes(name));
    return remaining.length ? remaining : null;
  }
  return [...picked, ...categories];
}

/** The selection after a category pill is clicked: narrow to it from All, otherwise toggle it. */
function afterCategoryClick(data, category) {
  if (allPicked(data)) return [category];
  if (!filters.categories.includes(category)) return [...filters.categories, category];
  const remaining = filters.categories.filter((name) => name !== category);
  return remaining.length ? remaining : null;
}

/** Repaints the city toggle swatches, for example after the theme changes. */
export function paintCityToggles() {
  const colors = themeColors().cities;
  for (const button of elements.cityToggles.querySelectorAll('button')) {
    button.querySelector('.city-swatch').style.background = colors[button.dataset.city];
  }
}

function updateNote(data) {
  const groups = filters.cities.includes('LA') ? unreliableGroupsPicked(data) : [];
  elements.filterNote.hidden = !groups.length;
  elements.filterNote.textContent = groups.length
    ? `LA's records before its 2024 NIBRS switch leave out most offenses without a victim, so its ${joinNames(groups)} numbers are unreliable and undercount.`
    : '';
  elements.filterNoteShort.hidden = !groups.length;
  elements.filterNoteShort.textContent = groups.length ? `LA's ${joinNames(groups)} numbers undercount.` : '';
}

/**
 * Builds the filter bar from the data and sets the defaults: every city, all crime, all dates, counts.
 * Calls onChange after any filter changes.
 */
export function setUpFilterBar(data, onChange) {
  const cityCodes = Object.keys(data.cities);
  filters.cities = [...cityCodes];
  elements.cityToggles.replaceChildren(...cityCodes.map((code) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'pill city-toggle';
    button.dataset.city = code;
    button.setAttribute('aria-pressed', 'true');
    button.innerHTML = `<span class="city-swatch"></span>${data.cities[code].name}`;
    return button;
  }));
  paintCityToggles();
  const pressCities = () => {
    for (const button of elements.cityToggles.querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(filters.cities.includes(button.dataset.city)));
    }
  };

  // One reset beside each setting, shown only while that setting differs from its default.
  const resets = Object.fromEntries(FILTER_SETTINGS.map((setting) => {
    const reset = resetButton('Reset', () => resetFilters(setting));
    reset.element.classList.add('filter-reset');
    reset.element.setAttribute('aria-label', `Reset ${setting}`);
    reset.element.hidden = true;
    return [setting, reset.element];
  }));
  elements.cityToggles.after(resets.cities);
  elements.measurePills.after(resets.measure);
  elements.endDate.closest('.filter-field').append(resets.dates);
  elements.groupPills.after(resets.crimes);

  // The categories are the fine print of the crime groups, so they stay folded away until asked for.
  // Folding them changes nothing that is picked.
  const total = crimeCategories(data).length;
  const showCategories = (open) => {
    elements.categoryToggle.setAttribute('aria-expanded', String(open));
    elements.categoryPills.hidden = !open;
  };
  elements.categoryToggle.addEventListener('click', () => {
    showCategories(elements.categoryToggle.getAttribute('aria-expanded') !== 'true');
  });
  showCategories(false);

  /** Brings everything beside the pills in line with the filters: resets, the category count, the LA note. */
  const refresh = () => {
    const changedNow = changedFilters();
    for (const setting of FILTER_SETTINGS) resets[setting].hidden = !changedNow.includes(setting);
    elements.categorySummary.textContent = allPicked(data)
      ? `All ${total} selected` : `${filters.categories.length} of ${total} selected`;
    updateNote(data);
  };

  const changed = () => {
    refresh();
    onChange();
  };

  const applyPick = (picked) => {
    if (!picked) return; // keep at least one category
    setCategories(data, picked);
    changed();
  };
  const groupOptions = crimeGroups(data).map((group) => ({ value: group, label: group }));
  groupPills = createPills(elements.groupPills, [{ value: '', label: 'All' }, ...groupOptions], { pressed: [] },
    (group) => applyPick(afterGroupClick(data, group)), { multiple: true });
  // A divider before each group's first category shows the grouping.
  const categoryOptions = crimeCategories(data).map((category, i, all) => ({
    value: category.category, label: category.category, divider: i > 0 && all[i - 1].group !== category.group,
  }));
  categoryPills = createPills(elements.categoryPills, categoryOptions, { pressed: [] },
    (category) => applyPick(afterCategoryClick(data, category)), { multiple: true });
  setCategories(data, crimeCategories(data).map((category) => category.category));

  const first = data.metadata.cities.map((city) => city.first_date).sort()[0];
  const last = data.metadata.cities.map((city) => city.last_date).sort().at(-1);
  const presets = datePresets(first, last);
  for (const input of [elements.startDate, elements.endDate]) {
    input.min = first;
    input.max = last;
  }
  /** Sets the range, and presses the preset that covers exactly those dates, if one does. */
  const setDates = (start, end) => {
    filters.start = elements.startDate.value = start;
    filters.end = elements.endDate.value = end;
    const match = presets.find((preset) => preset.start === start && preset.end === end);
    rangePills?.select(match ? match.value : '');
  };
  setDates(presets[0].start, presets[0].end);
  rangePills = createPills(elements.rangePills, presets, presets[0].value, (value) => {
    const preset = presets.find((candidate) => candidate.value === value);
    setDates(preset.start, preset.end);
    // Two presets can cover the same dates, such as All data and a year; the one clicked stays pressed.
    rangePills.select(value);
    changed();
  });

  elements.cityToggles.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    const on = button.getAttribute('aria-pressed') === 'true';
    if (on && filters.cities.length === 1) return; // keep at least one city
    button.setAttribute('aria-pressed', String(!on));
    filters.cities = cityCodes.filter((code) => elements.cityToggles
      .querySelector(`[data-city="${code}"]`).getAttribute('aria-pressed') === 'true');
    changed();
  });

  for (const input of [elements.startDate, elements.endDate]) {
    input.addEventListener('change', () => {
      if (!input.value) {
        input.value = input === elements.startDate ? filters.start : filters.end;
        return;
      }
      // Typed dates can fall outside min and max; pull them back inside the data.
      if (input.value < first) input.value = first;
      if (input.value > last) input.value = last;
      // Keep the range valid by moving the other end when the two cross.
      if (elements.startDate.value > elements.endDate.value) {
        const other = input === elements.startDate ? elements.endDate : elements.startDate;
        other.value = input.value;
      }
      filters.start = elements.startDate.value;
      filters.end = elements.endDate.value;
      const match = presets.find((preset) => preset.start === filters.start && preset.end === filters.end);
      rangePills.select(match ? match.value : '');
      changed();
    });
  }

  const measurePills = createPills(elements.measurePills, [
    { value: 'count', label: 'Offense count' },
    { value: 'rate', label: 'Per 100,000 residents' },
  ], filters.measure, (measure) => {
    filters.measure = measure;
    changed();
  });

  let lockedMeasure = null;
  const paintMeasure = () => {
    measurePills.select(lockedMeasure ?? filters.measure);
    measurePills.setDisabled(lockedMeasure !== null);
  };

  defaults = {
    cities: [...filters.cities], categories: [...filters.categories], start: filters.start, end: filters.end, measure: filters.measure,
  };
  controls = {
    set(values) {
      if (values.cities) {
        filters.cities = cityCodes.filter((code) => values.cities.includes(code));
        pressCities();
      }
      if (values.categories) {
        setCategories(data, values.categories);
        // A selection the group pills cannot show in full opens the categories, so it can be read.
        const partial = selectionItems(data).some((item) => item.kind === 'category');
        if (partial) showCategories(true);
      }
      if (values.start || values.end) setDates(values.start ?? filters.start, values.end ?? filters.end);
      if (values.measure) {
        filters.measure = values.measure;
        paintMeasure();
      }
      changed();
    },
    lockMeasure(measure, reason) {
      lockedMeasure = measure;
      paintMeasure();
      elements.measureLockNote.hidden = measure === null;
      elements.measureLockNote.textContent = measure === null ? '' : reason;
    },
  };
  refresh();
}

/** One line describing the selection, for the page header. */
export function describeSelection(data) {
  const cities = filters.cities.map((code) => data.cities[code].name).join(', ');
  return `${cities} · ${describeCrimes(data)} · ${formatDate(filters.start)} – ${formatDate(filters.end)}`;
}
