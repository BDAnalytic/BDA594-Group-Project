// The footer every page shares: that the site is a student project and not official, how far to trust
// the data, where the sources are listed, and the copyright line. Each page holds an empty
// <footer id="siteFooter"> for it.

const FOOTER_HTML = `
  <p>A student project for BDA/GEOG 594 at San Diego State University, Fall 2026. It is not affiliated with or endorsed by the Cities of Los Angeles, San Diego or San Francisco or their police departments, and it is not an official San Diego State University publication. The emblems belong to their owners and are shown only to identify each city.</p>
  <p>Crime data comes as reported on each city's open data portal and is reshaped by this project, so figures may differ from official statistics. It is provided as is, with no guarantee of accuracy. Sources are listed under <a href="about.html#data-sources">About › Data sources</a>.</p>
  <p>© 2026 Bad Data Analytics</p>`;

/** Fills the page's #siteFooter. */
export function setUpFooter() {
  const footer = document.getElementById('siteFooter');
  footer.classList.add('site-footer');
  footer.innerHTML = FOOTER_HTML;
}
