import assert from 'node:assert/strict';
import { it } from 'node:test';

import { importFrontend, loadPage } from './helpers/page.js';

it('ends every page with the same footer: not official, data as reported, a link to the sources, and the copyright', async () => {
  const footers = [];
  for (const file of ['index.html', 'dashboard.html', 'recommendations.html', 'about.html']) {
    const { document } = loadPage(file);
    const { setUpFooter } = await importFrontend('shared/footer.js');
    setUpFooter();
    const footer = document.querySelector('main > footer#siteFooter');
    assert.equal(footer, document.querySelector('main').lastElementChild, `${file}: the footer comes last`);
    assert.equal(footer.querySelector('a').getAttribute('href'), 'about.html#data-sources', file);
    footers.push(footer.textContent);
  }
  assert.equal(new Set(footers).size, 1, 'one footer text, whatever the page');
  const [text] = footers;
  assert.match(text, /not affiliated with or endorsed by the Cities of Los Angeles, San Diego or San Francisco or their police departments/);
  assert.match(text, /not an official San Diego State University publication/);
  assert.match(text, /emblems belong to their owners/);
  assert.match(text, /no guarantee of accuracy/);
  assert.match(text, /© 2026 Bad Data Analytics/);
  assert.doesNotMatch(text, / -AI/);
});
