// Daily series for the Trends tab: a city's value on every day it has data, and rolling averages of it.

import { PER_RESIDENTS, datesBetween, populationFor } from '../shared/data.js';
import { filters } from './filters.js';

/**
 * The city's offenses in `categories` (or offenses per 100,000 residents) on every day it has
 * data, at 0 on days with none. Rates use the population of each day's year.
 */
export function dailyValues(data, city, categories) {
  const totals = new Map();
  for (const row of data.dailyCounts) {
    if (row.city === city && categories.has(row.category)) {
      totals.set(row.date, (totals.get(row.date) ?? 0) + row.count);
    }
  }
  const { first_date: first, last_date: last } = data.cities[city];
  return datesBetween(first, last).map((date) => {
    const count = totals.get(date) ?? 0;
    const population = populationFor(data, city, Number(date.slice(0, 4)));
    return { date, value: filters.measure === 'rate' ? (count * PER_RESIDENTS) / population : count };
  });
}

/**
 * Mean of each day and the days before it; null until a full window is available. A window with
 * no offenses is exactly 0: the running sum can keep a rounding residue after its last nonzero
 * day leaves, and indexing would treat that residue as a real first value.
 */
export function trailingAverage(points, days) {
  let sum = 0;
  let nonZeroDays = 0;
  return points.map((point, i) => {
    sum += point.value;
    if (point.value !== 0) nonZeroDays += 1;
    if (i >= days) {
      const leaving = points[i - days].value;
      sum -= leaving;
      if (leaving !== 0) nonZeroDays -= 1;
    }
    if (i < days - 1) return { date: point.date, value: null };
    return { date: point.date, value: nonZeroDays ? sum / days : 0 };
  });
}
