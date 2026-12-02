// The footer every page shares: that the site is a student project and not official, how far to trust
// the data, where the sources are listed, and the copyright line. Its paragraphs come from content.js
// (`site.footer`). Each page holds an empty <footer id="siteFooter"> for it.

import { content } from './content.js';
import { richText } from './content-format.js';

/** Fills the page's #siteFooter, one paragraph per entry in content.js. */
export function setUpFooter() {
  const footer = document.getElementById('siteFooter');
  footer.classList.add('site-footer');
  footer.replaceChildren(...(content.site.footer ?? []).map((text) => {
    const paragraph = document.createElement('p');
    paragraph.append(...richText(text));
    return paragraph;
  }));
}
