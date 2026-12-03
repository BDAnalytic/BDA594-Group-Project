import assert from 'node:assert/strict';
import { join } from 'node:path';
import { before, describe, it } from 'node:test';
import { pathToFileURL } from 'node:url';

import { importFrontend, loadPage } from './helpers/page.js';
import { FRONTEND } from './helpers/paths.js';

let filters;
let correlationPoints;
let spearman;
let linearFit;

// correlation.js imports filters.js by its plain path, so the test sets the same `filters` object.
before(async () => {
  loadPage();
  ({ filters } = await import(pathToFileURL(join(FRONTEND, 'dashboard/filters.js')).href));
  ({ correlationPoints, spearman, linearFit } = await importFrontend('dashboard/correlation.js'));
});

function pick(categories, start = '2025-01-01', end = '2025-03-31') {
  Object.assign(filters, { cities: ['LA', 'SD', 'SF'], categories, start, end });
}

const shape = (zip, city) => ({ properties: { ZIP_CODE: zip, PO_NAME: `Town ${zip}`, city } });
const census = (population, poverty, income, home) => ({
  Total_Population: population, Poverty_Rate: poverty, Median_Household_Income: income, Median_Home_Value: home,
});
const zipRow = (city, zip, month, category, count) => ({ city, zip, month, category, count });
const areaRow = (city, division, month, category, count) => ({ city, division, month, category, count });
const estimate = (population, poverty, income, home) => ({
  population, poverty_rate: poverty, median_household_income: income, median_home_value: home,
});

// ZIP rows are by category, as in zip_monthly.json: there is no group field.
const DATA = {
  groupOf: { Robbery: 'Violent', Burglary: 'Property', Theft: 'Property' },
  zipShapes: {
    features: [
      shape('92101', 'SD'), shape('92102', 'SD'), shape('92103', 'SD'), shape('92104', 'SD'), shape('92105', 'SD'),
      shape('92626', null), shape('94110', 'SF'),
    ],
  },
  socio: {
    92101: census(20000, 10, 80000, 600000),
    92102: census(50000, 25, 60000, 500000),
    92103: census(999, 12, 70000, 550000),
    92104: census(1000, 30, null, 400000),
    92626: census(30000, 5, 90000, 900000),
    94110: census(40000, 8, 120000, 1200000),
  },
  zipMonthly: [
    zipRow('SD', '92101', '2025-01', 'Burglary', 40),
    zipRow('SD', '92101', '2025-01', 'Theft', 60),
    zipRow('SD', '92101', '2025-01', 'Robbery', 10),
    zipRow('SD', '92101', '2025-02', 'Burglary', 20),
    zipRow('SD', '92101', '2025-03', 'Burglary', 500),
    zipRow('SD', '92102', '2025-03', 'Theft', 7),
    zipRow('SD', '92103', '2025-01', 'Theft', 5),
    zipRow('SD', '92104', '2025-01', 'Theft', 1),
    zipRow('SD', '92105', '2025-01', 'Theft', 3),
    zipRow('SD', '92626', '2025-01', 'Theft', 9999),
    zipRow('SF', '94110', '2025-01', 'Theft', 80),
    zipRow('LA', null, '2025-01', 'Theft', 5000),
  ],
  areaSocio: {
    Central: estimate(50000, 20, 50000, 500000),
    Hollywood: estimate(100000, 15, 70000, null),
    Harbor: estimate(800, 18, 60000, 450000),
  },
  divisionMonthly: [
    areaRow('LA', 'Central', '2025-01', 'Burglary', 100),
    areaRow('LA', 'Central', '2025-01', 'Robbery', 50),
    areaRow('LA', 'Central', '2025-02', 'Theft', 25),
    areaRow('LA', 'Central', '2025-03', 'Theft', 1000),
    areaRow('LA', 'Hollywood', '2025-01', 'Theft', 30),
    areaRow('LA', 'Harbor', '2025-01', 'Theft', 9),
    areaRow('LA', 'Elsewhere', '2025-01', 'Theft', 777),
    areaRow('SD', 'Central', '2025-01', 'Burglary', 9999),
  ],
};

const point = (result, label) => result.points.find((candidate) => candidate.label === label);

describe('correlationPoints for ZIP cities', () => {
  it('counts only the picked categories and scales them to 100,000 residents', () => {
    pick(['Burglary'], '2025-01-01', '2025-02-28');
    const zip = point(correlationPoints(DATA, 'SD', 'poverty'), 'ZIP 92101 · Town 92101');
    assert.equal(zip.count, 60);
    assert.equal(zip.y, 300);
  });

  it('sums picked categories from different groups', () => {
    pick(['Robbery', 'Theft'], '2025-01-01', '2025-01-31');
    const zip = point(correlationPoints(DATA, 'SD', 'poverty'), 'ZIP 92101 · Town 92101');
    assert.equal(zip.count, 70);
    assert.equal(zip.y, 350);
  });

  it('rounds the date range out to the whole months it touches', () => {
    pick(['Burglary'], '2025-02-15', '2025-03-02');
    const zip = point(correlationPoints(DATA, 'SD', 'poverty'), 'ZIP 92101 · Town 92101');
    assert.equal(zip.count, 520);
  });

  it('plots a ZIP with no offenses in the range at zero', () => {
    pick(['Theft'], '2025-01-01', '2025-02-28');
    const zip = point(correlationPoints(DATA, 'SD', 'poverty'), 'ZIP 92102 · Town 92102');
    assert.equal(zip.count, 0);
    assert.equal(zip.y, 0);
  });

  it("takes x from the chosen factor's column", () => {
    pick(['Theft']);
    const at = (factor) => point(correlationPoints(DATA, 'SD', factor), 'ZIP 92101 · Town 92101').x;
    assert.equal(at('poverty'), 10);
    assert.equal(at('income'), 80000);
    assert.equal(at('homeValue'), 600000);
  });

  it('carries the offense count and population for the hover', () => {
    pick(['Burglary'], '2025-01-01', '2025-01-31');
    const zip = point(correlationPoints(DATA, 'SD', 'poverty'), 'ZIP 92101 · Town 92101');
    assert.equal(zip.count, 40);
    assert.equal(zip.population, 20000);
  });

  it('leaves out ZIPs outside the map area without counting them as left off', () => {
    pick(['Theft']);
    const result = correlationPoints(DATA, 'SD', 'poverty');
    assert.equal(point(result, 'ZIP 92626 · Town 92626'), undefined);
    assert.equal(result.tooSmall + result.noValue + result.points.length, 5);
  });

  it('plots only the city’s own ZIPs', () => {
    pick(['Theft']);
    assert.deepEqual(correlationPoints(DATA, 'SF', 'poverty').points.map((p) => p.label), ['ZIP 94110 · Town 94110']);
    assert.equal(point(correlationPoints(DATA, 'SD', 'poverty'), 'ZIP 94110 · Town 94110'), undefined);
  });

  it('leaves off ZIPs under 1,000 residents or with no population, and keeps exactly 1,000', () => {
    pick(['Theft']);
    const result = correlationPoints(DATA, 'SD', 'poverty');
    assert.equal(result.tooSmall, 2);
    assert.equal(point(result, 'ZIP 92103 · Town 92103'), undefined);
    assert.equal(point(result, 'ZIP 92105 · Town 92105'), undefined);
    assert.ok(point(result, 'ZIP 92104 · Town 92104'));
  });

  it('leaves off ZIPs with no value for the chosen factor only', () => {
    pick(['Theft']);
    const income = correlationPoints(DATA, 'SD', 'income');
    assert.equal(income.noValue, 1);
    assert.equal(point(income, 'ZIP 92104 · Town 92104'), undefined);
    const poverty = correlationPoints(DATA, 'SD', 'poverty');
    assert.equal(poverty.noValue, 0);
    assert.equal(point(poverty, 'ZIP 92104 · Town 92104').x, 30);
  });

  it('names the unit ZIP codes', () => {
    pick(['Theft']);
    assert.equal(correlationPoints(DATA, 'SD', 'poverty').unit, 'ZIP codes');
  });
});

describe('correlationPoints for Los Angeles', () => {
  it('plots one point per LAPD area from the area estimates', () => {
    pick(['Burglary'], '2025-01-01', '2025-02-28');
    const result = correlationPoints(DATA, 'LA', 'poverty');
    assert.equal(result.unit, 'LAPD areas');
    assert.deepEqual(result.points.map((p) => p.label), ['Central area', 'Hollywood area']);
    const central = point(result, 'Central area');
    assert.equal(central.count, 100);
    assert.equal(central.y, 200);
    assert.equal(central.x, 20);
    assert.equal(central.population, 50000);
  });

  it('counts only the picked categories and months', () => {
    pick(['Burglary', 'Theft'], '2025-01-01', '2025-02-28');
    assert.equal(point(correlationPoints(DATA, 'LA', 'poverty'), 'Central area').count, 125);
  });

  it('ignores other cities’ rows, areas with no estimate, and LA’s ZIP rows', () => {
    pick(['Theft', 'Burglary'], '2025-01-01', '2025-03-31');
    const result = correlationPoints(DATA, 'LA', 'poverty');
    assert.equal(point(result, 'Central area').count, 1125);
    assert.equal(point(result, 'Elsewhere area'), undefined);
  });

  it('plots an area with no offenses in the range at zero', () => {
    pick(['Robbery'], '2025-02-01', '2025-02-28');
    const hollywood = point(correlationPoints(DATA, 'LA', 'poverty'), 'Hollywood area');
    assert.equal(hollywood.count, 0);
    assert.equal(hollywood.y, 0);
  });

  it('leaves off areas under 1,000 residents', () => {
    pick(['Theft']);
    const result = correlationPoints(DATA, 'LA', 'poverty');
    assert.equal(result.tooSmall, 1);
    assert.equal(point(result, 'Harbor area'), undefined);
  });

  it('leaves off areas with no value for the chosen factor', () => {
    pick(['Theft']);
    const result = correlationPoints(DATA, 'LA', 'homeValue');
    assert.equal(result.noValue, 1);
    assert.equal(point(result, 'Hollywood area'), undefined);
  });
});

describe('spearman', () => {
  it('matches the textbook value for a small data set', () => {
    assert.ok(Math.abs(spearman([1, 2, 3, 4, 5], [5, 6, 7, 8, 7]) - 0.8207826817) < 1e-9);
  });

  it('is 1 for any rising relationship and -1 for any falling one', () => {
    assert.equal(spearman([1, 2, 3, 4], [1, 10, 100, 1000]), 1);
    assert.equal(spearman([1, 2, 3, 4], [9, 7, 3, 1]), -1);
  });

  it('gives tied values the average of the ranks they span', () => {
    assert.ok(Math.abs(spearman([1, 2, 3, 4], [1, 1, 2, 2]) - 4 / Math.sqrt(20)) < 1e-12);
    // Lowest rank for ties gives 0.9078, highest 0.9165 and first-come order 1.
    assert.ok(Math.abs(spearman([1, 2, 3, 4, 5, 6], [1, 1, 2, 3, 3, 3]) - Math.sqrt(6 / 7)) < 1e-12);
  });

  it('needs at least 3 points', () => {
    assert.equal(spearman([1, 2], [3, 4]), null);
    assert.ok(Math.abs(spearman([1, 2, 3], [1, 3, 2]) - 0.5) < 1e-12);
  });

  it('is null when either list never varies', () => {
    assert.equal(spearman([1, 2, 3, 4], [5, 5, 5, 5]), null);
    assert.equal(spearman([2, 2, 2], [1, 2, 3]), null);
  });
});

describe('linearFit', () => {
  it('finds the slope and intercept of an exact line', () => {
    const fit = linearFit([0, 1, 2, 3], [1, 3, 5, 7]);
    assert.equal(fit.slope, 2);
    assert.equal(fit.intercept, 1);
  });

  it('fits least squares through scattered points', () => {
    const fit = linearFit([1, 2, 3], [2, 2, 5]);
    assert.equal(fit.slope, 1.5);
    assert.equal(fit.intercept, 0);
  });

  it('is null for a single point or when x never varies', () => {
    assert.equal(linearFit([1], [1]), null);
    assert.equal(linearFit([2, 2, 2], [1, 2, 3]), null);
  });
});
