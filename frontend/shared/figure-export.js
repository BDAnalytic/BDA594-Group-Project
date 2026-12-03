// Download buttons that save a figure, as shown on screen, as a 300 dpi PNG 6.5 inches wide.
// Plotly charts are redrawn at that width; page elements such as maps, the timeline and tables keep
// their layout and are drawn at whatever resolution makes them that wide. html-to-image embeds the
// page's web fonts, which it can read because the pages load their remote stylesheets with crossorigin.

const DPI = 300;
const WIDTH_INCHES = 6.5;
const WIDTH_PX = Math.round(DPI * WIDTH_INCHES);
// A CSS pixel is 1/96 inch: a chart laid out CHART_WIDTH wide and drawn at SCALE fills WIDTH_PX.
const CSS_PX_PER_INCH = 96;
const CHART_WIDTH = WIDTH_INCHES * CSS_PX_PER_INCH;
const SCALE = DPI / CSS_PX_PER_INCH;
const GAP_CSS_PX = 16;
const HTML_TO_IMAGE = 'https://cdn.jsdelivr.net/npm/html-to-image@1.11.11/+esm';
const ICON = '<svg class="figure-download-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>';

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let crc = n;
  for (let bit = 0; bit < 8; bit += 1) crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
  return crc >>> 0;
});

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * The PNG bytes with a pHYs chunk after the header, telling programs such as Word how many pixels
 * make an inch. The canvas writes no pHYs chunk of its own.
 */
export function withDpi(png, dpi = DPI) {
  const pixelsPerMeter = Math.round(dpi / 0.0254);
  const chunk = new Uint8Array(21);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, 9);
  chunk.set([...'pHYs'].map((letter) => letter.charCodeAt(0)), 4);
  view.setUint32(8, pixelsPerMeter);
  view.setUint32(12, pixelsPerMeter);
  chunk[16] = 1; // the unit is the meter
  view.setUint32(17, crc32(chunk.subarray(4, 17)));

  // The 8-byte signature and the 25-byte IHDR chunk come first in every PNG.
  const headerEnd = 33;
  const result = new Uint8Array(png.length + chunk.length);
  result.set(png.subarray(0, headerEnd));
  result.set(chunk, headerEnd);
  result.set(png.subarray(headerEnd), headerEnd + chunk.length);
  return result;
}

/** A file name such as compare-offenses-by-category-2026-12-03.png. */
export function fileName(section, name, date = new Date()) {
  const slug = `${section} ${name}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `${slug}-${date.toLocaleDateString('en-CA')}.png`;
}

function isPlotlyChart(element) {
  return element.classList.contains('js-plotly-plot');
}

/**
 * The chart redrawn CHART_WIDTH wide, from Plotly's SVG at print resolution with the page's fonts
 * embedded, since an SVG drawn as an image cannot load fonts of its own.
 */
async function plotlyCanvas(chart, htmlToImage) {
  const height = chart._fullLayout.height;
  const url = await Plotly.toImage(chart, { format: 'svg', width: CHART_WIDTH, height });
  // Plotly leaves the quotes of a font name such as "Source Sans 3" unescaped inside style attributes.
  const markup = decodeURIComponent(url.slice(url.indexOf(',') + 1)).replace(/font-family: "([^"]+)"/g, "font-family: '$1'");
  const svg = new DOMParser().parseFromString(markup, 'image/svg+xml').documentElement;
  svg.setAttribute('width', String(CHART_WIDTH * SCALE));
  svg.setAttribute('height', String(height * SCALE));
  const fonts = document.createElementNS('http://www.w3.org/2000/svg', 'style');
  fonts.textContent = await htmlToImage.getFontEmbedCSS(chart);
  svg.prepend(fonts);

  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(svg))}`;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  canvas.getContext('2d').drawImage(image, 0, 0);
  return canvas;
}

/** The figures drawn one under another on the card's background, `WIDTH_PX` wide. */
async function figureCanvas(figures, background) {
  const pages = figures.filter((figure) => !isPlotlyChart(figure));
  const pixelRatio = WIDTH_PX / Math.max(...pages.map((figure) => figure.offsetWidth), 1);
  const htmlToImage = await import(HTML_TO_IMAGE);
  const filter = (node) => !(node instanceof Element && node.matches('.figure-download'));

  const parts = [];
  for (const figure of figures) {
    parts.push(isPlotlyChart(figure)
      ? await plotlyCanvas(figure, htmlToImage)
      // The figure's own margins would shift it inside an image of its size, clipping its bottom.
      : await htmlToImage.toCanvas(figure, { pixelRatio, filter, backgroundColor: background, style: { margin: '0' } }));
  }

  const gap = Math.round(GAP_CSS_PX * SCALE);
  const result = document.createElement('canvas');
  result.width = WIDTH_PX;
  result.height = parts.reduce((total, part) => total + part.height, 0) + gap * (parts.length - 1);
  const context = result.getContext('2d');
  context.fillStyle = background;
  context.fillRect(0, 0, result.width, result.height);
  let top = 0;
  for (const part of parts) {
    context.drawImage(part, 0, top);
    top += part.height + gap;
    release(part);
  }
  return result;
}

/** Frees a canvas's pixels now: Safari otherwise keeps them until garbage collection, and caps the total. */
function release(canvas) {
  canvas.width = 0;
  canvas.height = 0;
}

async function save(canvas, name) {
  const blob = await new Promise((resolve) => { canvas.toBlob(resolve, 'image/png'); });
  const png = withDpi(new Uint8Array(await blob.arrayBuffer()));
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([png], { type: 'image/png' }));
  link.download = name;
  link.click();
  // Revoked later, since some browsers start the download after click() returns.
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

/**
 * An icon button that saves `figures` as one PNG: elements, stacked top to bottom, or a function that
 * draws the figure itself and resolves to a canvas the given number of pixels wide. `nameOf` gives
 * the figure's name for the button's label and the file.
 */
export function downloadButton(nameOf, figures) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'figure-download';
  button.title = `Download PNG (${DPI} dpi)`;
  button.innerHTML = ICON;
  button.setAttribute('aria-label', `Download ${nameOf()} as PNG`);
  button.addEventListener('click', async () => {
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
    try {
      const background = getComputedStyle(button.closest('.section-card') ?? document.body).backgroundColor;
      const section = button.closest('[role="tabpanel"]')?.getAttribute('aria-label')
        ?? document.querySelector('main').className.match(/([\w-]+)-page\b/)[1];
      const canvas = typeof figures === 'function' ? await figures(WIDTH_PX) : await figureCanvas(figures, background);
      await save(canvas, fileName(section, nameOf()));
      release(canvas);
    } catch (error) {
      console.error(error);
    } finally {
      button.disabled = false;
      button.removeAttribute('aria-busy');
    }
  });
  return button;
}

/** Puts `button` at the right end of the heading's line, leaving the heading's own spacing as it was. */
export function besideHeading(heading, button) {
  const row = document.createElement('div');
  row.className = 'figure-head';
  heading.replaceWith(row);
  row.append(heading, button);
}

/**
 * Adds a download button for every element with a data-figure attribute, which lists the ids of the
 * elements to save. A heading gets the button at the end of its line, named by its text; any other
 * element holds the button itself, named by its data-figure-name.
 */
export function addFigureDownloads() {
  for (const marker of document.querySelectorAll('[data-figure]')) {
    const figures = marker.dataset.figure.split(' ').map((id) => document.getElementById(id));
    const isHeading = /^H[1-6]$/.test(marker.tagName);
    const button = downloadButton(() => (isHeading ? marker.textContent : marker.dataset.figureName), figures);
    if (isHeading) besideHeading(marker, button);
    else marker.append(button);
  }
}
