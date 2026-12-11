import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { importFrontend, loadPage } from './helpers/page.js';

const { window, document } = loadPage();
const cards = await importFrontend('shared/hover-card.js');

const MODEL = {
  color: '#2563eb',
  title: 'San Diego',
  subtitle: 'Theft <b>',
  value: '1,234',
  unit: 'offenses',
  sections: [{ heading: 'Census', rows: [{ label: 'Population', value: '12,000', color: '#ff0000' }, { label: 'Poverty', value: '9%' }] }],
  note: 'Few days of data',
};

describe('cardHtml', () => {
  it('puts the title in a header strip of the series color, then the value, rows and note', () => {
    const holder = document.createElement('div');
    holder.innerHTML = cards.cardHtml(MODEL);
    const card = holder.firstElementChild;
    assert.ok(card.classList.contains('hover-card'));
    assert.ok(!card.classList.contains('hover-card-neutral'));
    assert.match(card.getAttribute('style'), /--tip-color: #2563eb/);
    assert.equal(card.querySelector('.hover-card-title').textContent, 'San Diego');
    assert.equal(card.querySelector('.hover-card-subtitle').textContent, 'Theft <b>');
    assert.equal(card.querySelector('.hover-card-value').textContent, '1,234');
    assert.equal(card.querySelector('.hover-card-unit').textContent, 'offenses');
    assert.equal(card.querySelector('.hover-card-heading').textContent, 'Census');
    const rows = [...card.querySelectorAll('.hover-card-row')].map((row) => row.textContent);
    assert.deepEqual(rows, ['Population12,000', 'Poverty9%']);
    assert.match(card.querySelector('.hover-card-dot').getAttribute('style'), /--tip-dot: #ff0000/);
    assert.equal(card.querySelector('.hover-card-note').textContent, 'Few days of data');
  });

  it('escapes every string and gives a model without a color the neutral header', () => {
    const html = cards.cardHtml({ title: '<script>x</script>', body: ['a & b'] });
    assert.ok(!html.includes('<script>'));
    assert.match(html, /hover-card-neutral/);
    assert.match(html, /a &amp; b/);
  });

  it('shows a zero value but leaves out an empty one', () => {
    assert.match(cards.cardHtml({ title: 'x', value: 0 }), /hover-card-value">0</);
    assert.doesNotMatch(cards.cardHtml({ title: 'x', value: '' }), /hover-card-value/);
  });
});

describe('cardText', () => {
  it('reads the card as one line', () => {
    assert.equal(cards.cardText(MODEL),
      'San Diego · Theft <b> · 1,234 offenses · Census: · Population: 12,000 · Poverty: 9% · Few days of data');
  });
});

describe('placeBeside', () => {
  it('goes right of and below the pointer when there is room', () => {
    assert.deepEqual(cards.placeBeside(100, 100, 200, 100, 1000, 800), { left: 114, top: 114 });
  });

  it('flips to the left and above near the right and bottom edges', () => {
    assert.deepEqual(cards.placeBeside(900, 750, 200, 100, 1000, 800), { left: 686, top: 636 });
  });

  it('stays inside the window when it fits on neither side', () => {
    assert.deepEqual(cards.placeBeside(150, 10, 300, 100, 320, 800), { left: 8, top: 24 });
    const { left } = cards.placeBeside(160, 100, 310, 100, 320, 800);
    assert.equal(left, 8);
  });
});

describe('the floating card', () => {
  it('shows beside the pointer and hides on Escape and on a scroll', () => {
    cards.showCard(cards.cardHtml(MODEL), 50, 60);
    const float = document.querySelector('.hover-card-float');
    assert.ok(cards.cardShown());
    assert.equal(float.getAttribute('aria-hidden'), 'true');
    assert.deepEqual(cards.lastCardPoint(), { x: 50, y: 60 });
    cards.attachChartCards(document.createElement('div'), () => null);   // starts the dismissal listeners
    document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape' }));
    assert.ok(!cards.cardShown());
    cards.showCard(cards.cardHtml(MODEL), 50, 60);
    window.dispatchEvent(new window.Event('scroll'));
    assert.ok(!cards.cardShown());
  });

  it('shows the card a chart describes for its hover points and hides it on unhover', () => {
    const handlers = {};
    const chart = document.createElement('div');
    document.body.append(chart);
    chart.on = (type, handler) => { handlers[type] = handler; };
    chart.removeAllListeners = (type) => { delete handlers[type]; };
    cards.attachChartCards(chart, (points) => ({ title: `Point ${points[0].x}` }));
    handlers.plotly_hover({ points: [{ x: 3 }], event: { clientX: 20, clientY: 30 } });
    assert.ok(cards.cardShown());
    assert.equal(document.querySelector('.hover-card-float .hover-card-title').textContent, 'Point 3');
    assert.deepEqual(cards.lastCardPoint(), { x: 20, y: 30 });
    handlers.plotly_unhover();
    assert.ok(!cards.cardShown());
    assert.equal(chart.dataset.hoverCards, '');
  });
});

describe('button tips', () => {
  it('shows a button\'s data-tip when the keyboard focuses it, and hides it when focus leaves', () => {
    cards.setUpButtonTips();
    const button = document.createElement('button');
    button.dataset.tip = 'Switch to dark mode';
    document.body.append(button);
    document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Tab' }));
    button.focus();
    const float = document.querySelector('.hover-card-float');
    assert.ok(cards.cardShown());
    assert.ok(float.classList.contains('hover-card-tip'));
    assert.equal(float.textContent, 'Switch to dark mode');
    button.blur();
    assert.ok(!cards.cardShown());
  });
});
