// Page entry point: loads the data, sets up the banner and footer, wires the filter bar and tabs, and renders the active tab.

import { setUpBanner } from '../shared/banner.js';
import { reportContentProblems } from '../shared/content-format.js';
import { setUpFooter } from '../shared/footer.js';
import { renderCompare, resizeCompare, setUpCompare } from './compare.js';
import { dashboardCaption } from './caption.js';
import { correlationContext, renderCorrelation } from './correlation.js';
import { loadData } from '../shared/data.js';
import { currentTheme, formatNumber, joinNames } from '../shared/display.js';
import { showState, stateMessage } from '../shared/feedback.js';
import { addFigureDownloads, setFigureCaption } from '../shared/figure-export.js';
import {
  categoryMatches, changedFilters, describeSelection, filters, lockMeasure, paintCityToggles, resetFilters, setFilters, setUpFilterBar,
} from './filters.js';
import { readLink } from './link.js';
import { onAreaChange, setTabOpener } from './selection.js';
import { setUpToolbar } from './toolbar.js';
import { mapContext, renderMap, resizeMap, setMapTheme, setUpMap } from './map.js';
import { renderTrends, setUpTrends } from './trends.js';
import { renderStatistics, setUpStatistics } from './statistics.js';

const elements = Object.fromEntries([
  'status', 'dashboardMeta', 'tabBar', 'filterDock', 'filterBar', 'filterPanel', 'filterTools',
].map((id) => [id, document.getElementById(id)]));

// The filter bar's open, closed and docked states. It works before the data arrives.
const toolbar = setUpToolbar({
  dock: elements.filterDock,
  bar: elements.filterBar,
  panel: elements.filterPanel,
  tools: elements.filterTools,
  onReset: () => resetFilters(),
});

const RENDERERS = {
  compare: renderCompare,
  statistics: renderStatistics,
  correlation: renderCorrelation,
  map: renderMap,
  trends: renderTrends,
};

let data = null;
let activeTab = 'compare';
// Each filter or theme change bumps the version; a tab re-renders on show only if it's behind.
let version = 0;
const renderedVersion = {};

function selectionTotal() {
  let total = 0;
  for (const row of data.dailyCounts) {
    if (filters.cities.includes(row.city) && row.date >= filters.start && row.date <= filters.end
      && categoryMatches(data, row.category)) total += row.count;
  }
  return total;
}

/**
 * Draws the open tab. A tab that fails to draw says so in its own panel and leaves the filter bar and
 * the other tabs working; its version stays behind, so the next filter change or visit tries again.
 */
function renderActiveTab() {
  const name = activeTab;
  const panel = elements.tabBar.ownerDocument.getElementById(`${name}Panel`);
  try {
    RENDERERS[name](data);
    renderedVersion[name] = version;
    showState(panel);
  } catch (error) {
    console.error(error);
    // The charting and map libraries come from another site. If one did not arrive, trying again
    // cannot help; reloading the page can.
    const missing = name === 'map'
      ? (typeof L === 'undefined' && 'The map library did not load.')
      : (typeof Plotly === 'undefined' && 'The charting library did not load.');
    if (missing) {
      showState(panel, 'error', missing, {
        detail: 'Check your connection, then reload the page. Your filters are unchanged.',
        action: { label: 'Reload the page', onClick: () => window.location.reload() },
      });
      return;
    }
    showState(panel, 'error', 'This tab could not be drawn.', {
      detail: 'Your filters are unchanged, and the other tabs still work.',
      action: { label: 'Try again', onClick: () => { if (activeTab === name) renderActiveTab(); } },
    });
  }
}

function render() {
  version += 1;
  elements.dashboardMeta.textContent = `${describeSelection(data)} · ${formatNumber(selectionTotal())} offenses`;
  toolbar.update(changedFilters().length);
  renderActiveTab();
}

/**
 * Draws the page for the first time. A link into the dashboard may ask for filters: they are applied,
 * and a message above the tabs says which filters the link set and anything it asked for that the
 * data does not have. A plain address opens on the defaults.
 */
function openLink() {
  const groups = {};
  for (const { category, group } of data.categories) {
    if (group !== 'Non-Crime') (groups[group] ??= []).push(category);
  }
  const link = readLink(window.location.search, {
    cities: Object.keys(data.cities), groups, first: filters.start, last: filters.end,
  });
  // Setting the filters draws the page; otherwise it is drawn here.
  if (link.applied.length) setFilters(link.filters);
  else render();
  if (!link.applied.length && !link.problems.length) return;
  const set = joinNames(link.applied);
  const message = stateMessage(link.problems.length ? 'partial' : 'info',
    link.applied.length ? `This link set the ${set}.` : 'This link\'s filters could not be used, so the defaults are shown.',
    {
      detail: [...link.problems, link.applied.length ? 'Reset filters returns to the defaults.' : ''].filter(Boolean).join(' '),
      action: { label: 'Dismiss', onClick: () => message.remove() },
    });
  message.classList.add('link-message');
  elements.tabBar.before(message);
}

/**
 * The Correlation tab plots rates and nothing else, so while it is open the Measure switch shows
 * "per 100,000 residents" and cannot be changed. The reader's own choice is kept and comes back
 * with any other tab.
 */
function lockMeasureFor(name) {
  if (name === 'correlation') {
    lockMeasure('rate', 'Correlation always uses offenses per 100,000 residents, so places of different sizes can be compared. Your Measure choice is kept for the other tabs.');
  } else {
    lockMeasure();
  }
}

/** Shows a tab's panel, rendering it first if the filters changed since it was last drawn. */
function showTab(name) {
  activeTab = name;
  for (const tab of elements.tabBar.querySelectorAll('[role="tab"]')) {
    const selected = tab.dataset.tab === name;
    tab.classList.toggle('active', selected);
    tab.setAttribute('aria-selected', String(selected));
    tab.tabIndex = selected ? 0 : -1;
    document.getElementById(tab.getAttribute('aria-controls')).hidden = !selected;
  }
  if (!data) return;
  lockMeasureFor(name);
  if (renderedVersion[name] !== version) {
    renderActiveTab();
  } else {
    // Charts drawn while their panel was hidden need resizing once it's visible.
    for (const chart of document.querySelectorAll(`#${name}Panel .js-plotly-plot`)) Plotly.Plots.resize(chart);
    if (name === 'map') resizeMap();
    if (name === 'compare') resizeCompare();
  }
}

async function init() {
  reportContentProblems();
  setUpBanner({
    onThemeChange: () => {
      setMapTheme(currentTheme());
      if (!data) return;
      paintCityToggles();
      render();
    },
  });
  setUpFooter();
  addFigureDownloads();
  // A saved figure says above the picture what it shows, in the page's own words.
  setFigureCaption((figure) => (data ? dashboardCaption(data, figure, { correlation: correlationContext, map: mapContext }) : null));
  // The home page links straight to a tab, such as dashboard.html#map.
  const linkedTab = window.location.hash.slice(1);
  if (linkedTab in RENDERERS) showTab(linkedTab);
  // Arrow keys move between the tabs and Home and End go to the ends, as the tab pattern expects;
  // only the open tab is in the Tab order, so Tab goes from the tabs straight into the panel.
  elements.tabBar.addEventListener('keydown', (event) => {
    const tabs = [...elements.tabBar.querySelectorAll('[role="tab"]')];
    const at = tabs.indexOf(event.target.closest('[role="tab"]'));
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: tabs.length - 1 }[event.key];
    if (at < 0 || to === undefined) return;
    event.preventDefault();
    const next = tabs[(to + tabs.length) % tabs.length];
    showTab(next.dataset.tab);
    next.focus();
  });
  elements.tabBar.addEventListener('click', (event) => {
    const tab = event.target.closest('[role="tab"]');
    if (tab) showTab(tab.dataset.tab);
  });

  await load();
}

/**
 * Loads the data and draws the page. Until it arrives, a message above the tabs says so and each
 * chart's place is held. A failed load says what failed and offers another try; nothing has been
 * selected yet, so there is no selection to lose.
 */
async function load() {
  const main = elements.tabBar.closest('main');
  // One message above the tabs, where the reader is looking while the page fills in.
  // A retry is a second call, so the message it replaces is found on the page, not remembered here.
  let message = elements.tabBar.parentElement.querySelector(':scope > .state-message');
  const say = (kind, text, options) => {
    message?.remove();
    message = kind ? stateMessage(kind, text, options) : null;
    if (message) elements.tabBar.before(message);
  };
  main.setAttribute('aria-busy', 'true');
  elements.status.classList.remove('error');
  elements.status.textContent = 'Loading data…';
  say('loading', 'Loading data…');
  try {
    data = await loadData();
  } catch (error) {
    console.error(error);
    main.removeAttribute('aria-busy');
    elements.status.textContent = `Error loading data: ${error.message}`;
    elements.status.classList.add('error');
    say('error', 'The data could not be loaded.', {
      detail: `${error.message}. Check your connection and try again.`,
      action: { label: 'Try again', onClick: load },
    });
    return;
  }
  main.removeAttribute('aria-busy');
  say();
  setUpFilterBar(data, render);
  setUpTrends(data);
  setUpCompare(data);
  setUpMap(data);
  setUpStatistics(data);
  lockMeasureFor(activeTab);
  // A place marked on the Map or a Correlation chart is marked on both. Only those two tabs draw it,
  // and each is drawn again when next shown; no filter and no total changes.
  setTabOpener(showTab);
  // Links in a tab's text that open another tab, such as Compare's pointer to Trends.
  for (const button of document.querySelectorAll('[data-open-tab]')) {
    button.addEventListener('click', () => {
      showTab(button.dataset.openTab);
      elements.tabBar.querySelector(`[data-tab="${button.dataset.openTab}"]`)?.focus();
    });
  }
  onAreaChange(() => {
    version += 1;
    renderActiveTab();
  });
  openLink();
  const { metadata } = data;
  elements.status.textContent = `Data exported ${metadata.exported_at.slice(0, 10)} from crime.db built ${metadata.database_built_at.slice(0, 10)}.`;
}

init();
