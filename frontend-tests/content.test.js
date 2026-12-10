import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { importFrontend, loadPage } from './helpers/page.js';

const { document } = loadPage('index.html');
const { content } = await importFrontend('shared/content.js');
const { checkContent, fillPlaceholders, richText } = await importFrontend('shared/content-format.js');

/** The rendered text and element tags of a piece of content text. */
function rendered(text) {
  const holder = document.createElement('p');
  holder.append(...richText(text));
  return { html: holder.innerHTML, text: holder.textContent };
}

describe('content.js', () => {
  it('has no problems as checked in', () => {
    assert.deepEqual(checkContent(content), []);
  });

  it('turns [label](address) into links and **words** into bold, keeping everything else as text', () => {
    assert.equal(rendered('See [About](about.html#limitations) or [the FBI](https://le.fbi.gov/).').html,
      'See <a href="about.html#limitations">About</a> or <a href="https://le.fbi.gov/">the FBI</a>.');
    assert.equal(rendered('Our view: **adopt NIBRS codes.**').html, 'Our view: <strong>adopt NIBRS codes.</strong>');
    assert.equal(rendered('<b>not HTML</b> & [jump](#src-1)').html, '&lt;b&gt;not HTML&lt;/b&gt; &amp; <a href="#src-1">jump</a>');
    assert.equal(rendered('A [bad link](javascript:void) stays text.').html, 'A bad link stays text.');
  });

  it('fills scorecard counts as whole numbers and everything else as percentages, leaving unknown names as written', () => {
    const quality = { rows: 448973, cases: 406675, with_time: 97.64 };
    assert.equal(fillPlaceholders('{rows} rows for {cases} cases, {with_time} timed', quality), '448,973 rows for 406,675 cases, 97.6% timed');
    assert.equal(fillPlaceholders('{with_coordinates} placed', quality), '{with_coordinates} placed');
  });

  it('names each editing mistake and where it is', () => {
    const broken = structuredClone(content);
    broken.site.intro = '  ';
    broken.site.pages[1].href = 'https://example.com/dashboard';
    broken.site.pages[2].id = 'home';
    broken.site.footer[1] = 'See [the sources](ftp://example.com).';
    broken.recommendations.scorecard.rows[0].LA = ['maybe', 'Yes, {witht_time}'];
    broken.recommendations.rawRows.notes.SD[0].kind = 'warning';
    broken.recommendations.timeline.deadline = '1/1/2021';
    broken.recommendations.timeline.lanes.SF[0][2] = 'legacy';
    broken.recommendations.timeline.events[0].sources = [13];
    delete broken.recommendations.timeline.events[1].sources;
    broken.recommendations.sources.list[0].url = 'le.fbi.gov';

    assert.deepEqual(checkContent(broken), [
      'content.js: site.intro is missing or blank',
      'content.js: site.pages[1].href is "https://example.com/dashboard", not a page of this site such as about.html',
      'content.js: site.pages[2].id repeats "home"',
      'content.js: site.footer[1] links to "ftp://example.com", which is not an https:// URL or a page of this site',
      'content.js: recommendations.scorecard.rows[0].LA[0] is "maybe"; use one of yes, partly, no',
      'content.js: recommendations.scorecard.rows[0].LA[1] uses {witht_time}, which is not a count or percentage in source_samples.json',
      'content.js: recommendations.rawRows.notes.SD[0].kind is "warning"; use one of problem, strength',
      'content.js: recommendations.timeline.deadline is "1/1/2021", not a YYYY-MM-DD date',
      'content.js: recommendations.timeline.lanes.SF[0][2] is "legacy"; use one of own, nibrs',
      'content.js: recommendations.timeline.events[0].sources cites 13, but the Sources list has 12',
      'content.js: recommendations.timeline.events[1].sources is missing; use [] for an event with no source',
      'content.js: recommendations.sources.list[0].url is "le.fbi.gov", not an https:// URL',
    ]);
  });

  it('reports a missing section without stopping the check', () => {
    const missing = structuredClone(content);
    delete missing.home;
    delete missing.recommendations.view.paragraphs;
    const problems = checkContent(missing);
    assert.ok(problems.includes('content.js: home.cards.compare.kicker is missing or blank'), problems.join('\n'));
    assert.ok(problems.includes('content.js: recommendations.view.paragraphs is missing or empty'), problems.join('\n'));
    assert.ok(problems.some((problem) => problem.startsWith('content.js: recommendations.sources')) === false, 'the rest still checks clean');
  });
});

describe('links to the dashboard with filters', () => {
  it('accepts a page address with a query and a spot, and still refuses other addresses', async () => {
    const { isLinkAddress } = await importFrontend('shared/content-format.js');
    for (const address of ['dashboard.html?crimes=Society&measure=rate#compare', 'dashboard.html?cities=LA#map', 'dashboard.html?from=2025-01-01&to=2025-12-31', 'about.html#limitations']) {
      assert.ok(isLinkAddress(address), address);
    }
    for (const address of ['dashboard.html?x=<script>', 'javascript:alert(1)', '../secret.html', 'dashboard.html? a=b']) {
      assert.ok(!isLinkAddress(address), address);
    }
  });

  it('checks the home page\'s scope and closing links, and a recommendation\'s evidence', async () => {
    const { checkContent } = await importFrontend('shared/content-format.js');
    const { content } = await importFrontend('shared/content.js');
    assert.deepEqual(checkContent(content), []);
    const broken = structuredClone(content);
    broken.home.next.links[0].href = 'https://example.com/';
    broken.home.scope.figures.days = ' ';
    broken.recommendations.recommendations.items[3].evidence = 'See [this](ftp://example.com/x).';
    const problems = checkContent(broken);
    assert.equal(problems.length, 3, problems.join('\n'));
    assert.match(problems.join('\n'), /home\.scope\.figures\.days is missing or blank/);
    assert.match(problems.join('\n'), /home\.next\.links\[0\]\.href/);
    assert.match(problems.join('\n'), /recommendations\.recommendations\.items\[3\]\.evidence links to "ftp:/);
  });
});
