// The banner every page shares: title, intro, the cities' emblems, California's county outlines, the
// theme toggle and buttons to the other two pages. Each page holds an empty
// <header id="siteBanner" data-page="home|dashboard|about"> for it.

import { drawOutline } from './outlines.js';

// Site order; the banner links every page but the current one, the first as the filled button.
const PAGES = [
  { id: 'home', href: 'index.html', label: 'Home' },
  { id: 'dashboard', href: 'dashboard.html', label: 'Open the dashboard' },
  { id: 'about', href: 'about.html', label: 'About us' },
];

// California's coast runs about 58 degrees off horizontal, from Crescent City down to San Diego, so
// this turn lays it nearly flat along the banner's bottom edge, with the ocean below.
const COAST_ROTATION = 55;

const BANNER_HTML = `
  <svg id="countyOutlines" class="county-outlines" aria-hidden="true" focusable="false"></svg>
  <div class="header-text">
    <div class="eyebrow">California Crime Dashboard</div>
    <h1>Los Angeles, San Diego, and San Francisco compared</h1>
    <p class="meta banner-intro">Each city publishes its crime reports in its own format. This dashboard puts them on one shared scale, so the three cities can be compared side by side.</p>
    <nav class="banner-actions" aria-label="Pages"></nav>
  </div>
  <div class="banner-emblems">
    <img src="images/la-city-seal.png" alt="Seal of the City of Los Angeles" width="240" height="240">
    <img src="images/sd-police-patch.png" alt="San Diego Police Department patch" width="211" height="240">
    <img src="images/sf-police-patch.png" alt="San Francisco Police Department patch" width="195" height="240">
  </div>
  <div class="header-actions">
    <button id="themeToggle" class="theme-toggle secondary" type="button">
      <svg class="theme-icon theme-icon-sun" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></svg>
      <svg class="theme-icon theme-icon-moon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>
      <span id="themeToggleText" class="visually-hidden"></span>
    </button>
  </div>`;

/** Applies a theme. The toggle's hidden text and tooltip name the action it offers. */
function setTheme(toggle, theme) {
  document.documentElement.dataset.theme = theme;
  toggle.querySelector('#themeToggleText').textContent = theme === 'dark' ? 'Light mode' : 'Dark mode';
  toggle.title = theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';
}

function pageLink({ href, label }, index) {
  const link = document.createElement('a');
  link.className = index === 0 ? 'banner-cta' : 'banner-cta secondary';
  link.href = href;
  link.textContent = label;
  return link;
}

/**
 * Fills the page's #siteBanner and opens the page in dark mode. `onThemeChange` runs after each
 * toggle, for the page to redraw anything colored by the theme. Returns a promise that settles once
 * the county outlines are drawn, or skipped with a console warning when their file can't load.
 */
export function setUpBanner({ onThemeChange = () => {} } = {}) {
  const banner = document.getElementById('siteBanner');
  banner.classList.add('header-card', 'site-banner');
  banner.innerHTML = BANNER_HTML;
  const otherPages = PAGES.filter((page) => page.id !== banner.dataset.page);
  banner.querySelector('.banner-actions').replaceChildren(...otherPages.map(pageLink));

  const toggle = banner.querySelector('#themeToggle');
  setTheme(toggle, 'dark');
  toggle.addEventListener('click', () => {
    setTheme(toggle, document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
    onThemeChange();
  });

  // Decoration only, so nothing on the page waits for the outlines or fails without them.
  return fetch('data/county_outlines.geojson')
    .then((response) => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.json();
    })
    .then((counties) => drawOutline(banner.querySelector('#countyOutlines'), counties, { fit: 'xMidYMax meet', rotation: COAST_ROTATION }))
    .catch((error) => console.warn(`The county outlines could not be loaded (${error.message})`));
}
