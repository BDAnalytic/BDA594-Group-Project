import assert from 'node:assert/strict';
import { join } from 'node:path';
import { beforeEach, describe, it } from 'node:test';
import { pathToFileURL } from 'node:url';

import { FRONTEND } from './helpers/paths.js';
import { importFrontend, loadPage } from './helpers/page.js';

const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} is not ${expected}`);

let stats;

beforeEach(async () => {
  loadPage();
  stats = await importFrontend('dashboard/statistics.js');
});

describe('describe', () => {
  it('summarises a list of daily totals', () => {
    const summary = stats.describe([1, 2, 3, 4]);
    assert.equal(summary.n, 4);
    assert.equal(summary.sum, 10);
    near(summary.mean, 2.5);
    near(summary.median, 2.5);
    near(summary.q1, 1.75);
    near(summary.q3, 3.25);
    near(summary.sd, Math.sqrt(5 / 3));
  });

  it('ignores values that are not finite numbers', () => {
    const summary = stats.describe([2, NaN, Infinity, 4, null, undefined]);
    assert.equal(summary.n, 2);
    near(summary.mean, 3);
  });

  it('returns a complete summary of zeros for an empty list', () => {
    const summary = stats.describe([]);
    for (const key of ['n', 'sum', 'mean', 'median', 'sd', 'cv', 'skew', 'min', 'max', 'q1', 'q3', 'iqr', 'p90', 'p95']) {
      assert.equal(summary[key], 0, key);
    }
  });
});

describe('giniCoefficient', () => {
  it('is 0 when every day is equal', () => {
    near(stats.giniCoefficient([5, 5, 5, 5]), 0);
  });

  it('is 0.75 when one of four days holds every offense', () => {
    near(stats.giniCoefficient([0, 0, 0, 10]), 0.75);
  });

  it('is 0 for fewer than two days or no offenses', () => {
    assert.equal(stats.giniCoefficient([7]), 0);
    assert.equal(stats.giniCoefficient([0, 0, 0]), 0);
    assert.equal(stats.giniCoefficient([]), 0);
  });
});

describe('lorenzPoints', () => {
  it('accumulates the share of offenses from the quietest day up', () => {
    const { x, y } = stats.lorenzPoints([2, 1, 1]);
    assert.equal(x.length, 4);
    near(x[1], 100 / 3);
    near(x[3], 100);
    assert.deepEqual(y, [0, 25, 50, 100]);
  });

  it('falls back to the line of equality when there is nothing to plot', () => {
    assert.deepEqual(stats.lorenzPoints([]), { x: [0, 100], y: [0, 100] });
    assert.deepEqual(stats.lorenzPoints([0, 0]), { x: [0, 100], y: [0, 100] });
  });
});

describe('formatStat', () => {
  it('keeps one decimal at 1 and above, and for zero', () => {
    assert.equal(stats.formatStat(0), '0.0');
    assert.equal(stats.formatStat(1), '1.0');
    assert.equal(stats.formatStat(14.04), '14.0');
    assert.equal(stats.formatStat(8804.06), '8,804.1');
  });

  it('uses more decimals below 1 so a small rate is not 0.0', () => {
    assert.equal(stats.formatStat(0.022), '0.02');
    assert.equal(stats.formatStat(0.5), '0.50');
    assert.equal(stats.formatStat(0.0092), '0.009');
  });
});

describe('escapeHtml', () => {
  it('escapes the characters that can open a tag or attribute', () => {
    assert.equal(stats.escapeHtml('<img src=x onerror="a()">&\''), '&lt;img src=x onerror=&quot;a()&quot;&gt;&amp;&#39;');
  });

  it('leaves plain text and numbers alone', () => {
    assert.equal(stats.escapeHtml('Aggravated Assault'), 'Aggravated Assault');
    assert.equal(stats.escapeHtml(12), '12');
  });
});

describe('csvField', () => {
  it('quotes the field and doubles quotes inside it', () => {
    assert.equal(stats.csvField('plain'), '"plain"');
    assert.equal(stats.csvField('say "hi", ok'), '"say ""hi"", ok"');
  });
});

describe('fillZeroDays', () => {
  it('adds a 0 for each missing date and keeps the dates that have offenses', () => {
    const totals = new Map([['2025-01-02', 7]]);
    stats.fillZeroDays(totals, '2025-01-01', '2025-01-03');
    assert.deepEqual([...totals.entries()].sort(), [['2025-01-01', 0], ['2025-01-02', 7], ['2025-01-03', 0]]);
  });

  it('adds nothing when the range is empty', () => {
    const totals = new Map();
    stats.fillZeroDays(totals, '2025-01-05', '2025-01-01');
    assert.equal(totals.size, 0);
  });
});

describe('Statistics tab', () => {
  const DATA = {
    cities: {
      LA: { name: 'Los Angeles', first_date: '2025-01-01', last_date: '2025-01-04' },
      SD: { name: 'San Diego', first_date: '2025-01-01', last_date: '2025-01-02' },
    },
    groupOf: { Homicide: 'Violent', Burglary: 'Property' },
    populations: { LA: { 2025: 100000 }, SD: { 2025: 100000 } },
    dailyCounts: [
      { city: 'LA', date: '2025-01-01', category: 'Homicide', count: 4 },
      { city: 'LA', date: '2025-01-02', category: 'Burglary', count: 6 },
      { city: 'SD', date: '2025-01-01', category: 'Burglary', count: 2 },
    ],
  };

  let document;
  let filters;

  async function render(overrides) {
    ({ document } = loadPage());
    globalThis.Plotly = { react() {} };
    ({ filters } = await import(pathToFileURL(join(FRONTEND, 'dashboard/filters.js')).href));
    Object.assign(filters, {
      cities: ['LA', 'SD'], categories: ['Homicide', 'Burglary'], start: '2025-01-01', end: '2025-01-04', measure: 'count',
    }, overrides);
    const page = await importFrontend('dashboard/statistics.js');
    page.setUpStatistics(DATA);
    page.renderStatistics(DATA);
    return [...document.querySelectorAll('.stats-kpi-card')];
  }

  it('counts days with no matching offenses, so the mean is over every day', async () => {
    const [la] = await render({ categories: ['Homicide'] });
    assert.match(la.textContent, /4 days/);
    assert.match(la.textContent, /Daily Mean:\s*1\.0 offenses\/day/);
  });

  it('gives each city card its city colour', async () => {
    const [la, sd] = await render({});
    assert.equal(la.style.getPropertyValue('--city'), '#3987e5');
    assert.equal(sd.style.getPropertyValue('--city'), '#d95926');
  });

  it('keeps a city that has no matching offenses and shows its zeros', async () => {
    const [, sd] = await render({ categories: ['Homicide'] });
    assert.match(sd.textContent, /2 days/);
    assert.match(sd.textContent, /Daily Mean:\s*0\.0/);
    assert.match(sd.textContent, /Peak Day:\s*—/);
  });

  it('shows a no-data card for a city whose data ends before the selected dates', async () => {
    const [la, sd] = await render({ start: '2025-01-03', end: '2025-01-04' });
    assert.match(la.textContent, /2 days/);
    assert.match(sd.textContent, /No data for this city in the selected dates/);
  });

  it('shows category text as text, not markup', async () => {
    const injected = '<b id="injected">x</b>';
    const data = {
      ...DATA,
      dailyCounts: [{ city: 'LA', date: '2025-01-01', category: injected, count: 1 }],
    };
    ({ document } = loadPage());
    globalThis.Plotly = { react() {} };
    ({ filters } = await import(pathToFileURL(join(FRONTEND, 'dashboard/filters.js')).href));
    Object.assign(filters, { cities: ['LA'], categories: [injected], start: '2025-01-01', end: '2025-01-01', measure: 'count' });
    const page = await importFrontend('dashboard/statistics.js');
    page.setUpStatistics(data);
    page.renderStatistics(data);
    assert.equal(document.getElementById('injected'), null);
    assert.match(document.getElementById('statsTableBody').textContent, /<b id="injected">x<\/b>/);
  });

  it('still fills the records table when a city has no matching offenses', async () => {
    await render({ categories: ['Homicide'] });
    assert.equal(document.querySelectorAll('#statsTableBody tr').length, 1);
  });

  describe('small rates', () => {
    const RARE = {
      ...DATA,
      populations: { LA: { 2025: 10000000 }, SD: { 2025: 10000000 } },
      dailyCounts: [{ city: 'LA', date: '2025-01-01', category: 'Homicide', count: 4 }],
    };

    async function renderRare() {
      ({ document } = loadPage());
      globalThis.Plotly = { react() {} };
      ({ filters } = await import(pathToFileURL(join(FRONTEND, 'dashboard/filters.js')).href));
      Object.assign(filters, { cities: ['LA'], categories: ['Homicide', 'Burglary'], start: '2025-01-01', end: '2025-01-04', measure: 'rate' });
      const page = await importFrontend('dashboard/statistics.js');
      page.setUpStatistics(RARE);
      page.renderStatistics(RARE);
      return document.querySelector('.stats-kpi-card').textContent.replace(/\s+/g, ' ');
    }

    it('shows a rate under 1 with two decimals instead of 0.0', async () => {
      const card = await renderRare();
      assert.match(card, /Daily Mean: 0\.01 \/ 100k\/day/);
      assert.match(card, /Peak Day \(Jan 1, 2025\): 0\.04 \/ 100k/);
      assert.match(card, /0\.04 total \/ 100k/);
    });

    it('shows the records table rate with two decimals', async () => {
      await renderRare();
      assert.match(document.querySelector('#statsTableBody tr').lastElementChild.textContent, /^0\.04$/);
    });
  });

  describe('threshold query', () => {
    // Daily totals in the slider's range: LA 400, 600, 0, 0; SD 200, 0.
    const BIG = {
      ...DATA,
      dailyCounts: DATA.dailyCounts.map((row) => ({ ...row, count: row.count * 100 })),
    };

    async function renderBig(overrides) {
      ({ document } = loadPage());
      globalThis.Plotly = { react() {} };
      ({ filters } = await import(pathToFileURL(join(FRONTEND, 'dashboard/filters.js')).href));
      Object.assign(filters, {
        cities: ['LA', 'SD'], categories: ['Homicide', 'Burglary'], start: '2025-01-01', end: '2025-01-04', measure: 'count',
      }, overrides);
      const page = await importFrontend('dashboard/statistics.js');
      page.setUpStatistics(BIG);
      page.renderStatistics(BIG);
      return page;
    }

    function setThreshold(value) {
      const input = document.getElementById('statsThresholdInput');
      input.value = value;
      input.dispatchEvent(new document.defaultView.Event('input', { bubbles: true }));
      return input.value;
    }

    const question = () => document.getElementById('statsThresholdQuestion').textContent.replace(/\s+/g, ' ').trim();

    /** Each city's row as text, its parts separated by " | ". */
    const cityRows = () => [...document.querySelectorAll('.stats-threshold-city')]
      .map((row) => [...row.children].map((part) => part.textContent.trim()).filter(Boolean).join(' | '));

    it('asks the question with the slider\'s number, which starts at 400 and runs from 100 to 1,000', async () => {
      await renderBig({});
      const input = document.getElementById('statsThresholdInput');
      assert.equal(input.type, 'range');
      assert.deepEqual([input.min, input.max, input.step, input.value], ['100', '1000', '10', '400']);
      assert.equal(question(), 'How many days since 2025 did each city record at least 400 offenses?');
      assert.equal(document.getElementById('statsThresholdMax').textContent, '1,000');
      setThreshold('650');
      assert.equal(question(), 'How many days since 2025 did each city record at least 650 offenses?');
      assert.equal(input.getAttribute('aria-valuetext'), '650 offenses');
      // The bar is filled up to the knob: 550 of the 900 between the ends. The bubble shows the number.
      assert.equal(document.getElementById('statsThresholdTrack').style.getPropertyValue('--fill'), '61.11');
      assert.equal(document.getElementById('statsThresholdBubble').textContent, '650');
    });

    it('gives each city a row: its days at or above the number, their share of days, and of offenses', async () => {
      await renderBig({ categories: ['Homicide'] });
      assert.deepEqual(cityRows(), [
        'Los Angeles | 1 of 4 days | 25.0% | those days hold 100.0% of its offenses',
        'San Diego | 0 of 2 days | 0.0% | those days hold 0.0% of its offenses',
      ]);
      const [la] = document.querySelectorAll('.stats-threshold-city');
      assert.equal(la.style.getPropertyValue('--city'), '#3987e5');
      assert.equal(la.querySelector('.stats-threshold-meter > span').style.width, '25%');
      assert.equal(document.getElementById('statsThresholdOutput').getAttribute('aria-live'), 'polite');
    });

    it('takes a rate range in rate mode, and the share of offenses from counts', async () => {
      // 100 offenses on Jan 1 and 400 on Jan 2 in a city of ten million: rates of 1 and 4.
      const data = {
        ...DATA,
        populations: { LA: { 2025: 10000000 }, SD: { 2025: 10000000 } },
        dailyCounts: [
          { city: 'LA', date: '2025-01-01', category: 'Homicide', count: 100 },
          { city: 'LA', date: '2025-01-02', category: 'Homicide', count: 400 },
        ],
      };
      ({ document } = loadPage());
      globalThis.Plotly = { react() {} };
      ({ filters } = await import(pathToFileURL(join(FRONTEND, 'dashboard/filters.js')).href));
      Object.assign(filters, { cities: ['LA'], categories: ['Homicide'], start: '2025-01-01', end: '2025-01-02', measure: 'rate' });
      const page = await importFrontend('dashboard/statistics.js');
      page.setUpStatistics(data);
      page.renderStatistics(data);
      const input = document.getElementById('statsThresholdInput');
      assert.deepEqual([input.min, input.max, input.step, input.value], ['1', '70', '1', '20']);
      assert.match(question(), /at least 20 offenses per 100,000 residents\?$/);
      setThreshold('2');
      assert.deepEqual(cityRows(), ['Los Angeles | 1 of 2 days | 50.0% | those days hold 80.0% of its offenses']);
    });

    it('starts the slider over when the measure changes', async () => {
      const page = await renderBig({});
      setThreshold('700');
      filters.measure = 'rate';
      page.renderStatistics(BIG);
      assert.equal(document.getElementById('statsThresholdInput').value, '20');
      filters.measure = 'count';
      page.renderStatistics(BIG);
      assert.equal(document.getElementById('statsThresholdInput').value, '400');
    });

    it('names the span of days the question asks about', () => {
      const cities = [{ first_date: '2020-01-01', last_date: '2026-12-08' }, { first_date: '2020-01-01', last_date: '2026-11-28' }];
      assert.equal(stats.thresholdPeriod('2020-01-01', '2026-12-08', cities), 'since 2020');
      assert.equal(stats.thresholdPeriod('2019-06-01', '2026-12-31', cities), 'since 2020');
      assert.equal(stats.thresholdPeriod('2021-03-05', '2026-12-08', cities), 'since Mar 5, 2021');
      assert.equal(stats.thresholdPeriod('2020-01-01', '2023-06-30', cities), 'between Jan 1, 2020 and Jun 30, 2023');
    });

    it('works out the figures from a city\'s days and counts', () => {
      const values = new Map([['a', 1], ['b', 5], ['c', 0]]);
      const counts = new Map([['a', 1], ['b', 5]]);
      const figures = stats.thresholdFigures(values, counts, 5);
      assert.deepEqual([figures.days, figures.totalDays], [1, 3]);
      near(figures.dayShare, 100 / 3);
      near(figures.offenseShare, 500 / 6);
      assert.deepEqual(stats.thresholdFigures(new Map(), new Map(), 1), { days: 0, totalDays: 0, dayShare: 0, offenseShare: 0 });
    });

    it('shows the bubble above the knob only while the slider is dragged', async () => {
      await renderBig({});
      const view = document.defaultView;
      const track = document.getElementById('statsThresholdTrack');
      assert.equal(track.classList.contains('is-dragging'), false);
      document.getElementById('statsThresholdInput').dispatchEvent(new view.Event('pointerdown', { bubbles: true }));
      assert.equal(track.classList.contains('is-dragging'), true);
      view.dispatchEvent(new view.Event('pointerup'));
      assert.equal(track.classList.contains('is-dragging'), false);
    });

    it('says so when a city has no data in the selected dates', async () => {
      await renderBig({ start: '2025-01-03', end: '2025-01-04' });
      assert.equal(cityRows()[1], 'San Diego | No data in the selected dates');
    });

    it('counts the slider as a setting only when it is moved, and Reset puts it back', async () => {
      await renderBig({});
      const badge = document.querySelector('#statsSettings .modified-badge');
      assert.equal(badge.hidden, true);
      setThreshold('500');
      assert.equal(badge.hidden, false);
      [...document.querySelectorAll('#statsSettings button')].find((button) => /Reset/.test(button.textContent)).click();
      assert.equal(document.getElementById('statsThresholdInput').value, '400');
      assert.equal(badge.hidden, true);
    });

    it('narrows the records table, and its count, to the rows of the days at or above the number', async () => {
      await renderBig({});
      const tableRows = () => [...document.querySelectorAll('#statsTableBody tr')].map((row) => row.children[0].textContent + ' ' + row.children[3].textContent);
      assert.equal(tableRows().length, 3);
      setThreshold('500');
      const records = document.getElementById('statsThresholdRecords');
      records.checked = true;
      records.dispatchEvent(new document.defaultView.Event('change', { bubbles: true }));
      // Only LA's Jan 2, with 600 Burglaries, reaches 500.
      assert.deepEqual(tableRows(), ['2025-01-02 Burglary']);
      assert.match(document.getElementById('statsTableCount').textContent, /on the 1 city-days at or above 500 offenses per day/);
      // A new number redraws the narrowed table.
      setThreshold('400');
      assert.deepEqual(tableRows().sort(), ['2025-01-01 Homicide', '2025-01-02 Burglary']);
      // Switched off, every record shows again.
      records.checked = false;
      records.dispatchEvent(new document.defaultView.Event('change', { bubbles: true }));
      assert.equal(tableRows().length, 3);
    });

    it('draws the number on the box plot as a dashed line, and none above every day', async () => {
      const theme = { reference: '#9ca3af', text: '#374151' };
      const marks = stats.thresholdMarks(5, 6, theme, 1.5);
      assert.deepEqual(marks.shapes[0].line, { color: '#9ca3af', width: 1.5, dash: 'dash' });
      assert.deepEqual([marks.shapes[0].y0, marks.shapes[0].y1], [5, 5]);
      assert.equal(marks.annotations[0].text, 'At least 5');
      assert.deepEqual(stats.thresholdMarks(7, 6, theme, 1.5), { shapes: [], annotations: [] });
      assert.deepEqual(stats.thresholdMarks(null, 6, theme, 1.5), { shapes: [], annotations: [] });

      let layout = null;
      ({ document } = loadPage());
      globalThis.Plotly = { react(element, traces, drawnLayout) { if (element.id === 'statsBoxChart') layout = drawnLayout; } };
      ({ filters } = await import(pathToFileURL(join(FRONTEND, 'dashboard/filters.js')).href));
      Object.assign(filters, { cities: ['LA', 'SD'], categories: ['Homicide', 'Burglary'], start: '2025-01-01', end: '2025-01-04', measure: 'count' });
      const page = await importFrontend('dashboard/statistics.js');
      page.setUpStatistics(BIG);
      page.renderStatistics(BIG);
      assert.equal(layout.shapes[0].y0, 400);
    });
  });
});

describe('hover cards', () => {
  const city = { name: 'San Diego', color: '#eb6834', dates: ['2025-01-01', '2025-01-02', '2025-01-03', '2025-01-04', '2025-01-05'], values: [1, 2, 3, 4, 40] };

  it('heads a box with the median day and lists the quartiles and extremes', () => {
    const card = stats.boxCard(city, { curveNumber: 0, hoverOnBox: true }, 'daily offenses');
    assert.deepEqual([card.title, card.subtitle, card.value, card.unit], ['San Diego', '5 days', '3.0', 'daily offenses, median day']);
    assert.deepEqual(card.sections[0].rows.map((row) => [row.label, row.value]),
      [['Lowest day', '1.0'], ['Lower quartile', '2.0'], ['Upper quartile', '4.0'], ['Highest day', '40.0']]);
  });

  it('gives an outlier point its own day', () => {
    const card = stats.boxCard(city, { curveNumber: 0, pointIndex: 4 }, 'daily offenses');
    assert.deepEqual([card.subtitle, card.value, card.note], ['Jan 5, 2025', '40.0', 'An outlier day']);
  });

  it('reads a Lorenz point as the share of offenses on the lowest-crime days', () => {
    const card = stats.lorenzCard(city, 60, 12.5, 0.61);
    assert.deepEqual([card.subtitle, card.value, card.sections[0].rows[0].value], ['Gini 0.61', '12.5%', '60.0%']);
  });
});

describe('the distribution charts\' size and style', () => {
  const CHART_DATA = {
    cities: {
      LA: { city: 'LA', name: 'Los Angeles', first_date: '2025-01-01', last_date: '2025-01-04' },
      SD: { city: 'SD', name: 'San Diego', first_date: '2025-01-01', last_date: '2025-01-04' },
    },
    categories: [{ category: 'Homicide', group: 'Violent' }],
    groupOf: { Homicide: 'Violent' },
    dailyCounts: [1, 2, 3, 4].map((day) => ({ city: 'LA', date: `2025-01-0${day}`, category: 'Homicide', count: day })),
    populations: { LA: { 2025: 100000 }, SD: { 2025: 100000 } },
    metadata: { cities: [] },
  };

  /** Draws the charts with the Lorenz chart `width` px wide; `stacked` puts the box plot above it. */
  async function draw({ width = 578, stacked = false, style = '' } = {}) {
    const { document } = loadPage();
    const drawn = {};
    globalThis.Plotly = { react(element, traces, layout) { drawn[element.id] = { traces, layout }; } };
    const { filters } = await import(pathToFileURL(join(FRONTEND, 'dashboard/filters.js')).href);
    Object.assign(filters, { cities: ['LA', 'SD'], categories: ['Homicide'], start: '2025-01-01', end: '2025-01-04', measure: 'count' });
    const lorenz = document.getElementById('statsLorenzChart');
    Object.defineProperty(lorenz, 'clientWidth', { get: () => width });
    Object.defineProperty(lorenz, 'offsetTop', { get: () => (stacked ? 700 : 0) });
    lorenz.setAttribute('style', style);
    const page = await importFrontend('dashboard/statistics.js');
    const display = await importFrontend('shared/display.js');
    page.setUpStatistics(CHART_DATA);
    page.renderStatistics(CHART_DATA);
    return { page, display, box: drawn.statsBoxChart, curve: drawn.statsLorenzChart };
  }

  it('makes the Lorenz plot as tall as it is wide, within the height tokens', async () => {
    const { page } = await draw();
    const bounds = { minHeight: 360, maxHeight: 680 };
    // 578 px wide: a 490 px plot inside the side margins, plus two lines of key above and the axis title below.
    assert.equal(page.squareChartHeight(578, bounds), 490 + 86 + 68);
    assert.equal(page.squareChartHeight(2000, bounds), 680);
    assert.equal(page.squareChartHeight(200, bounds), 360);
    assert.equal(page.squareChartHeight(0, bounds), 360);
    // One key line per entry where only one fits across.
    assert.equal(page.chartMargin(300).t, 64 + 2 * 22);
  });

  it('draws both charts at that height with one margin, so their plots line up, and keeps the Lorenz plot square', async () => {
    const { box, curve } = await draw();
    assert.equal(box.layout.height, 644);
    assert.equal(curve.layout.height, 644);
    assert.deepEqual(box.layout.margin, curve.layout.margin);
    assert.deepEqual([curve.layout.yaxis.scaleanchor, curve.layout.yaxis.scaleratio], ['x', 1]);
  });

  it('drops the shared room from the box plot when the charts are stacked, keeping its plot the same size', async () => {
    const { box, curve } = await draw({ stacked: true });
    assert.equal(box.layout.margin.t, 24);
    assert.equal(box.layout.margin.b, 45);
    const plot = (layout) => layout.height - layout.margin.t - layout.margin.b;
    assert.equal(plot(box.layout), plot(curve.layout));
  });

  it('styles the marks from the tokens, and the line of equal days in the theme\'s reference color', async () => {
    const { box, curve, display } = await draw();
    assert.deepEqual([box.traces[0].marker.size, box.traces[0].marker.opacity, box.traces[0].line.width], [5, 0.8, 1.5]);
    assert.equal(curve.traces[0].line.width, 2);
    const equal = curve.traces.at(-1);
    assert.deepEqual([equal.line.color, equal.line.width], [display.themeColors().reference, 1.5]);

    const restyled = await draw({ style: '--dashboard-stats-box-point-size: 9px; --dashboard-stats-lorenz-line-width: 3px; --dashboard-stats-chart-max-height: 500px' });
    assert.equal(restyled.box.traces[0].marker.size, 9);
    assert.equal(restyled.curve.traces[0].line.width, 3);
    assert.equal(restyled.curve.layout.height, 500);
  });
});
