// Page entry point: loads the data, sets up the banner and footer, wires the filter bar and tabs, and renders the active tab.

import { setUpBanner } from '../shared/banner.js';
import { reportContentProblems } from '../shared/content-format.js';
import { setUpFooter } from '../shared/footer.js';
import { renderCompare, resizeCompare, setUpCompare } from './compare.js';
import { renderCorrelation } from './correlation.js';
import { loadData } from '../shared/data.js';
import { currentTheme, formatNumber } from '../shared/display.js';
import { showState, stateMessage } from '../shared/feedback.js';
import { addFigureDownloads } from '../shared/figure-export.js';
import { categoryMatches, describeSelection, filters, paintCityToggles, setUpFilterBar } from './filters.js';
import { renderMap, resizeMap, setMapTheme, setUpMap } from './map.js';
import { renderTrends, setUpTrends } from './trends.js';
import { renderStatistics, setUpStatistics } from './statistics.js';

const elements = Object.fromEntries([
  'status', 'dashboardMeta', 'tabBar',
].map((id) => [id, document.getElementById(id)]));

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
    showState(panel, 'error', 'This tab could not be drawn.', {
      detail: 'Your filters are unchanged, and the other tabs still work.',
      action: { label: 'Try again', onClick: () => { if (activeTab === name) renderActiveTab(); } },
    });
  }
}

function render() {
  version += 1;
  elements.dashboardMeta.textContent = `${describeSelection(data)} · ${formatNumber(selectionTotal())} offenses`;
  renderActiveTab();
}

/** Shows a tab's panel, rendering it first if the filters changed since it was last drawn. */
function showTab(name) {
  activeTab = name;
  for (const tab of elements.tabBar.querySelectorAll('[role="tab"]')) {
    const selected = tab.dataset.tab === name;
    tab.classList.toggle('active', selected);
    tab.setAttribute('aria-selected', String(selected));
    document.getElementById(tab.getAttribute('aria-controls')).hidden = !selected;
  }
  if (!data) return;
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
  // The home page links straight to a tab, such as dashboard.html#map.
  const linkedTab = window.location.hash.slice(1);
  if (linkedTab in RENDERERS) showTab(linkedTab);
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
  render();
  const { metadata } = data;
  elements.status.textContent = `Data exported ${metadata.exported_at.slice(0, 10)} from crime.db built ${metadata.database_built_at.slice(0, 10)}.`;
}

init();
