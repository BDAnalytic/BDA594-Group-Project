// Applies the reader's saved theme before the page first paints, so a page opened in light mode does
// not flash dark. Every page loads this as a plain script in its <head>; the pages' own scripts are
// modules, which run too late for that. banner.js saves the theme under the same key when the reader
// switches it. The theme is the only thing the site stores: filters, tabs and zoom always start over.
(function applySavedTheme() {
  try {
    var saved = window.localStorage.getItem('bda594-theme');
    if (saved === 'light' || saved === 'dark') document.documentElement.dataset.theme = saved;
  } catch (error) {
    // Storage is blocked, as it can be in an embedded page: the page stays in its default dark mode.
  }
}());
