// The banner every page shares: title, intro, the cities' emblems, California's county outlines, the
// theme toggle and a button to every page, the open one outlined. Its text comes from content.js
// (`site`). Each page holds an empty <header id="siteBanner" data-page="…"> for it, named by a page
// id in content.js.

import { content } from './content.js';
import { richText } from './content-format.js';
import { setUpBannerMotion } from './banner-motion.js';
import { setUpButtonTips } from './hover-card.js';
import { drawOutline } from './outlines.js';

// Each emblem file is 240 px tall, so the page shows them all at one height.
const EMBLEMS = [
  { code: 'LA', src: 'images/la-city-seal.png', width: 240 },
  { code: 'SD', src: 'images/sd-police-patch.png', width: 211 },
  { code: 'SF', src: 'images/sf-police-patch.png', width: 195 },
];

// California's coast runs about 58 degrees off horizontal, from Crescent City down to San Diego, so
// this turn lays it nearly flat along the banner's bottom edge, with the ocean below.
const COAST_ROTATION = 55;

const BANNER_HTML = `
  <svg id="countyOutlines" class="county-outlines" aria-hidden="true" focusable="false"></svg>
  <div class="header-text">
    <div class="eyebrow"></div>
    <h1></h1>
    <p class="meta banner-intro"></p>
    <nav class="banner-actions" aria-label="Pages"></nav>
  </div>
  <div class="banner-emblems"></div>
  <div class="header-actions">
    <button id="themeToggle" class="theme-toggle secondary" type="button">
      <svg class="theme-icon theme-icon-sun" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></svg>
      <svg class="theme-icon theme-icon-moon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>
      <span id="themeToggleText" class="visually-hidden"></span>
    </button>
  </div>`;

// The key shared/theme.js reads in each page's <head> to apply the saved theme before the first paint.
const THEME_KEY = 'bda594-theme';

/** Remembers the theme for the reader's next page or visit. Nothing else on the site is stored. */
function saveTheme(theme) {
  try {
    window.localStorage.setItem(THEME_KEY, theme);
  } catch (error) {
    // Storage is blocked, as it can be in an embedded page: the theme lasts for this page only.
  }
}

/** Applies a theme. The toggle's hidden text and tooltip name the action it offers. */
function setTheme(toggle, theme) {
  document.documentElement.dataset.theme = theme;
  toggle.querySelector('#themeToggleText').textContent = theme === 'dark' ? 'Light mode' : 'Dark mode';
  toggle.dataset.tip = theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';
}

// Each emblem sits in a frame that moves it and carries its shine, clipped to the image's own shape:
// the image is the mask, by its full address, since a relative one would be read against base.css.
function emblem({ code, src, width }) {
  const image = document.createElement('img');
  image.src = src;
  image.alt = content.site.emblems?.[code] ?? '';
  image.width = width;
  image.height = 240;
  const frame = document.createElement('span');
  frame.className = 'banner-emblem';
  frame.style.setProperty('--emblem-mask', `url("${image.src}")`);
  frame.append(image);
  return frame;
}

/** A button to one page: frosted ice when it leads elsewhere, pressed in for the page that is open. */
function pageLink({ id, href, label }, currentPage) {
  const link = document.createElement('a');
  link.className = 'banner-cta';
  link.href = href;
  link.textContent = label;
  if (id === currentPage) link.setAttribute('aria-current', 'page');
  return link;
}

/**
 * The page links again, as one slim row fixed to the top of the window. It shows only while the
 * banner, which holds the full-size links, is scrolled out of view, so the reader never sees both.
 * While hidden it is out of the tab order and unseen by screen readers.
 */
function setUpSiteNav(banner, pages) {
  const nav = document.createElement('nav');
  nav.id = 'siteNav';
  nav.className = 'site-nav';
  nav.setAttribute('aria-label', 'Pages');
  nav.hidden = true;
  const row = document.createElement('div');
  row.className = 'site-nav-row';
  row.append(...pages.map(({ id, href, label }) => {
    const link = document.createElement('a');
    link.className = 'site-nav-link';
    link.href = href;
    link.textContent = label;
    if (id === banner.dataset.page) link.setAttribute('aria-current', 'page');
    return link;
  }));
  nav.append(row);
  document.body.prepend(nav);
  // Shown once the banner has left through the top of the window. One measurement per scroll event
  // is cheap, and a banner with no size (a page without a layout) never shows the row.
  const update = () => {
    const box = banner.getBoundingClientRect();
    nav.hidden = box.height === 0 || box.bottom > 0;
  };
  window.addEventListener('scroll', update, { passive: true });
  window.addEventListener('resize', update);
}

/**
 * Fills the page's #siteBanner. The page opens in the theme theme.js applied in the <head>: the one the
 * reader last chose, or dark. `onThemeChange` runs after each toggle, for the page to redraw anything
 * colored by the theme. Returns a promise that settles once the county outlines are drawn, or skipped
 * with a console warning when their file can't load.
 */
export function setUpBanner({ onThemeChange = () => {} } = {}) {
  // Every page has the banner, so its setup turns on the hover tips of buttons with a data-tip.
  setUpButtonTips();
  const banner = document.getElementById('siteBanner');
  banner.classList.add('header-card', 'site-banner');
  banner.innerHTML = BANNER_HTML;
  const { site } = content;
  banner.querySelector('.eyebrow').textContent = site.eyebrow ?? '';
  banner.querySelector('h1').textContent = site.title ?? '';
  banner.querySelector('.banner-intro').replaceChildren(...richText(site.intro));
  const pages = (site.pages ?? []).map((page) => pageLink(page, banner.dataset.page));
  banner.querySelector('.banner-actions').replaceChildren(...pages);
  banner.querySelector('.banner-emblems').replaceChildren(...EMBLEMS.map(emblem));
  document.getElementById('siteNav')?.remove();
  setUpSiteNav(banner, site.pages ?? []);
  // The emblems and county outlines follow the pointer; the county under it stands out.
  setUpBannerMotion(banner);

  const toggle = banner.querySelector('#themeToggle');
  setTheme(toggle, document.documentElement.dataset.theme === 'light' ? 'light' : 'dark');
  toggle.addEventListener('click', () => {
    const theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    setTheme(toggle, theme);
    saveTheme(theme);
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
