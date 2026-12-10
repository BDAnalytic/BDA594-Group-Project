// The written text of the banner, the footer, the home page and the Recommendations page. Edit this
// file to change what they say; the pages lay it out. The About page has its own about-content.js,
// and the dashboard and the home page's answers are worked out from the data, so they stay in code.
//
// Formatting inside any text:
//   [label](address)  a link. The address is an https:// URL, another page such as about.html#limitations,
//                     or a spot on the same page such as #src-1.
//   **words**         bold.
// Nothing else is special: text is always inserted as text, never as HTML.
//
// On load, each page checks this file and lists any problems in the browser console (open the
// developer tools to see them): blank text, a link with a bad address, a citation to a source that
// isn't listed, an unknown rating or note kind, or a date that isn't YYYY-MM-DD. A broken link shows
// as plain text, and the rest of the page still renders.

export const content = {
  // The banner and footer every page shares.
  site: {
    eyebrow: 'California Crime Dashboard',
    title: 'Los Angeles, San Diego, and San Francisco compared',
    intro: 'Each city publishes its crime reports in its own format. This dashboard puts them on one shared scale, so the three cities can be compared side by side.',
    // The banner's buttons, in site order, shown on every page. The button whose `id` matches the
    // data-page on the page's banner is the current page: outlined, while the others are filled.
    pages: [
      { id: 'home', label: 'Home', href: 'index.html' },
      { id: 'dashboard', label: 'Dashboard', href: 'dashboard.html' },
      { id: 'recommendations', label: 'Lessons & Recommendations', href: 'recommendations.html' },
      { id: 'about', label: 'About us', href: 'about.html' },
    ],
    // What a screen reader says for each emblem.
    emblems: {
      LA: 'Seal of the City of Los Angeles',
      SD: 'San Diego Police Department patch',
      SF: 'San Francisco Police Department patch',
    },
    footer: [
      'A student project for BDA/GEOG 594 at San Diego State University, Fall 2026. It is not affiliated with or endorsed by the Cities of Los Angeles, San Diego or San Francisco or their police departments, and it is not an official San Diego State University publication. The emblems belong to their owners and are shown only to identify each city.',
      "Crime data comes as reported on each city's open data portal and is reshaped by this project, so figures may differ from official statistics. It is provided as is, with no guarantee of accuracy. Sources are listed under [About › Data sources](about.html#data-sources).",
      '© 2026 Bad Data Analytics',
    ],
  },

  // The home page's cards. Each card's answer and city lines are worked out from the data in home.js.
  home: {
    cards: {
      compare: { kicker: 'Compare', title: 'Which city has the highest crime rate?', link: 'Open Compare' },
      statistics: { kicker: 'Statistics', title: 'What does a typical day, month or year look like?', link: 'Open Statistics' },
      map: { kicker: 'Map + Census', title: 'Where are offenses concentrated?', link: 'Open the Map' },
      poverty: { kicker: 'Map + Census', title: 'How do offense rates differ with poverty?', link: 'Open Correlation' },
    },
    // Each card's figures are slides, one a period, then a chart of each full year. `label` follows the
    // card's question to name its carousel for screen readers ("Which city…? by period"); `show` starts
    // each dot's name ("Show: A week"); `periods` heads the slides, in order.
    carousel: {
      label: 'by period',
      show: 'Show',
      periods: { day: 'A day', week: 'A week', month: 'A month', year: 'A year', years: 'Each year' },
    },
    // The line above the cards that says what every finding covers; its sentence and the three
    // figures are worked out from the data. Each label follows its figure: "3 cities".
    scope: {
      title: 'What these findings cover',
      figures: { offenses: 'offenses counted', cities: 'cities', days: 'days covered' },
    },
    // The links under the findings, in order. `href` is a page of this site.
    next: {
      title: 'Go further',
      links: [
        { label: 'Explore the dashboard', text: 'Pick your own cities, crimes and dates.', href: 'dashboard.html' },
        { label: 'Lessons & Recommendations', text: 'What building this taught us about crime data.', href: 'recommendations.html' },
        { label: 'How the data was built', text: 'Sources, methods and limits.', href: 'about.html#methodology' },
      ],
    },
  },

  recommendations: {
    // The browser tab title.
    pageTitle: 'Recommendations · California City Crime Dashboard',

    view: {
      kicker: 'Lessons and recommendations',
      title: 'Our view',
      paragraphs: [
        'Crime data has abundant limitations. Reports can be inaccurate, the time of an offense is often a best guess, one incident can be counted once for every victim, and every city uses its own codes, categories and subcategories. Before any comparison on this dashboard was fair, those differences had to be found and fixed by hand.',
        'Los Angeles was the hardest. Its records come from two systems in two files: LAPD\'s own crime codes through 2024, and NIBRS from March 2024. The files overlap for most of 2024, count offenses differently, and had to be joined report by report. In the NIBRS file each offense still packs five fields into one cell: statute, legal code, felony or misdemeanor class, description and NIBRS code. Taking those cells apart took regular expressions written for two code formats. San Francisco was the easiest: one value per cell, a time of day and a location on nearly every row, and a column layout unchanged since 2018.',
        'Our recommendation follows: **adopt NIBRS codes, and publish them similar to the way San Francisco publishes their data.**',
      ],
      signature: 'Bad Data Analytics · Fall 2026',
      note: 'This page is our opinion, drawn from building the dashboard. For the documented limitations of each dataset, see [About › Limitations and ethics](about.html#limitations).',
    },

    // Each row asks one question of every city's file. A city's answer is [rating, text], where the
    // rating is 'yes', 'partly' or 'no'. In the text, {rows} and {cases} are counts from the raw
    // export, and any other {name} is a percentage from it: {with_time}, {with_coordinates}, and
    // {packed_offense_fields} (LA) or {packed_code_sections} (SD). See data/source_samples.json.
    // LA's counts and percentages are from its NIBRS file, the one sampled below.
    scorecard: {
      title: 'The three sources side by side',
      intro: "What each city's published file offers. Percentages count every row of the raw export as downloaded.",
      question: 'What the file offers',
      rows: [
        {
          label: 'Offenses coded to NIBRS',
          LA: ['partly', 'Since March 7, 2024; earlier records use LAPD\'s own crime codes'],
          SD: ['yes', 'Yes'],
          SF: ['no', "No: SFPD's own codes and categories"],
        },
        {
          label: 'One row per offense',
          LA: ['partly', 'In its NIBRS file, {rows} rows for {cases} cases; its 2020 to 2024 file has one row per report, with up to four crime codes'],
          SD: ['yes', 'Yes'],
          SF: ['yes', 'Yes'],
        },
        {
          label: 'One value per cell',
          LA: ['no', 'No: {packed_offense_fields} of offense cells pack five fields each'],
          SD: ['partly', 'Mostly: {packed_code_sections} of code sections join two or more statutes'],
          SF: ['yes', 'Yes'],
        },
        {
          label: 'Time of day',
          LA: ['yes', 'Yes, on {with_time} of rows'],
          SD: ['no', 'No: dates only ({with_time} of rows have a time)'],
          SF: ['yes', 'Yes, on {with_time} of rows'],
        },
        {
          label: 'Coordinates',
          LA: ['yes', 'Yes, on {with_coordinates} of rows'],
          SD: ['yes', 'Yes, on {with_coordinates} of rows'],
          SF: ['yes', 'Yes, on {with_coordinates} of rows'],
        },
        {
          label: 'Every offense type published',
          LA: ['partly', 'Partly: its 2020 to 2024 file leaves out most offenses without a victim; its NIBRS file, from March 2024, includes them'],
          SD: ['yes', 'Yes'],
          SF: ['partly', 'Mostly: very few sex offenses'],
        },
        {
          label: 'One date format',
          LA: ['yes', 'Yes, in both files used here'],
          SD: ['yes', 'Yes'],
          SF: ['yes', 'Yes'],
        },
      ],
    },

    // The real rows come from data/source_samples.json. Each note highlights the cells in its
    // columns, numbered in this order. A 'problem' is something the pipeline had to work around; a
    // 'strength' is something the other cities should copy.
    rawRows: {
      title: 'Straight from the source files',
      intro: 'Real rows, copied exactly as each city publishes them. Scroll a row sideways to see every column; the numbered cells match the notes below each one. Red cells highlight issues the pipeline needed to work around. Green cells highlight strengths that all cities should adopt.',
      notes: {
        LA: [
          { kind: 'strength', columns: ['UniqueNIBRNo'], note: 'One row per offense, each with its own ID, so this burglary and vandalism count once each.' },
          { kind: 'problem', columns: ['Date OCC', 'Time OCC'], note: 'The time appears twice: inside the date, and again as a number with no colon, 0805.' },
          { kind: 'problem', columns: ['NIBR Description'], note: 'Each offense cell packs a statute, legal code, class, description and NIBRS code.' },
          { kind: 'strength', columns: ['LOCATION', 'LAT', 'LON'], note: 'A block address with coordinates.' },
        ],
        SD: [
          { kind: 'problem', columns: ['occured_on'], note: 'A date with no time of day, as on every San Diego row.' },
          { kind: 'problem', columns: ['code_section'], note: 'Two statutes in one cell, joined by "||", with a trailing separator.' },
          { kind: 'problem', columns: ['geocode_status', 'block_addr', 'latitude', 'longitude'], note: 'Geocode status U: the address could not be located, so the address and coordinates are blank.' },
          { kind: 'strength', columns: ['ibr_offense'], note: 'The NIBRS offense code, in a column of its own.' },
        ],
        SF: [
          { kind: 'strength', columns: ['Incident Date', 'Incident Time'], note: 'The date and the time of day, each in its own column.' },
          { kind: 'strength', columns: ['Intersection', 'Latitude', 'Longitude'], note: 'The location at the nearest intersection, with coordinates.' },
          { kind: 'problem', columns: ['Incident Code', 'Incident Category'], note: "SFPD's own code and categories, not NIBRS." },
        ],
      },
    },

    // The chart runs from `start` to `end`. Each city's stripe along the line lists [from, to, format]
    // stretches, where the format is 'own' (the city's own format, dashed) or 'nibrs' (solid).
    // Dates are YYYY-MM-DD.
    timeline: {
      title: 'The road to NIBRS, 2016 to today',
      intro: "When each city's data moved to the FBI's National Incident-Based Reporting System (NIBRS), against the FBI's deadline and the dates this dashboard compares.",
      hint: 'Hover over, tap or click a badge for the full story and its sources.',
      // Marks the line's left end when an event happened before `start`.
      earlier: '◂ earlier',
      start: '2016-01-01',
      end: '2027-01-01',
      lanes: {
        LA: [['2016-01-01', '2024-03-07', 'own'], ['2024-03-07', '2027-01-01', 'nibrs']],
        SD: [['2016-01-01', '2020-01-01', 'own'], ['2020-01-01', '2027-01-01', 'nibrs']],
        SF: [['2016-01-01', '2027-01-01', 'own']],
      },
      deadline: '2021-01-01',
      comparisonStart: '2020-01-01',
      legend: {
        nibrs: 'Solid: NIBRS',
        own: "Dashed: the city's own format",
        deadline: 'FBI deadline, January 1, 2021',
        comparisons: 'Dashboard comparisons, from January 1, 2020',
      },
      // Who each event is about: its badge color and the table's Who column.
      who: { LA: 'Los Angeles', SD: 'San Diego', SF: 'San Francisco', FBI: 'FBI', dashboard: 'This dashboard' },
      // The column headings of the events table under the chart.
      table: { date: 'Date', who: 'Who', event: 'Event', sources: 'Sources' },
      // Each event's badge shows its short `label` and `date`, placed on the line at `on` (YYYY-MM-DD;
      // an event before `start` sits at the line's left end). `city` is one of the `who` keys above.
      // `text` is the full sentence shown when the badge opens and in the table, and `sources` are
      // numbers in the Sources list below, shown as [1], [2]; use [] for none.
      events: [
        { date: 'February 2016', on: '2016-02-09', city: 'FBI', label: 'FBI sets the 2021 deadline', text: 'The FBI approves January 1, 2021 as the date NIBRS replaces its older summary reporting.', sources: [1] },
        { date: 'May 2018', on: '2018-05-15', city: 'SF', label: 'SF opens a new records system', text: 'San Francisco starts publishing incident reports from its new records system; its 2003 to 2018 reports came from a system being retired.', sources: [6, 7] },
        { date: 'January 2020', on: '2020-01-01', city: 'SD', label: "SD's NIBRS data begins", text: "San Diego's NIBRS-coded open data begins: its earliest published file starts on January 1, 2020.", sources: [3] },
        { date: 'January 1, 2020', on: '2020-01-02', city: 'dashboard', label: 'Dashboard comparisons begin', text: "This dashboard's comparisons begin: the first date all three cities' files cover. Los Angeles needs two files to reach back this far, joined where LAPD moved to NIBRS in 2024.", sources: [8, 12] },
        { date: 'January 1, 2021', on: '2021-01-01', city: 'FBI', label: 'FBI deadline', text: 'The FBI retires summary reporting, and NIBRS becomes the only national format.', sources: [1, 2] },
        { date: '2021', on: '2021-07-01', city: 'SD', label: 'SD reports to NIBRS', text: "San Diego police begin reporting to NIBRS, according to the city's open data portal. The city's 2025 annual report gives 2023 instead.", sources: [3, 4] },
        { date: '2022', on: '2022-07-01', city: 'SD', label: 'SD region certified', text: "San Diego County agencies are certified under CIBRS, California's NIBRS program.", sources: [5] },
        { date: 'March 7, 2024', on: '2024-03-07', city: 'LA', label: 'LAPD moves to NIBRS', text: "Los Angeles police move to a NIBRS records system and call it a new baseline for crime counts, so earlier counts don't compare directly. The NIBRS datasets follow in October 2024.", sources: [8, 9] },
        { date: 'March 2024', on: '2024-03-29', city: 'SF', label: "SF's system falls short", text: "A San Francisco budget presentation says the police department's in-house system doesn't meet FBI or California reporting standards.", sources: [10] },
        { date: 'December 2025', on: '2025-12-15', city: 'SF', label: 'SF still not compliant', text: "A San Francisco Civil Service Commission item says the police department still needs a new records system to comply with NIBRS, and that its crime data hasn't been comparable with other agencies since 2021.", sources: [11] },
        { date: '2026', on: '2026-12-01', city: 'SF', label: "SF's move unconfirmed", text: 'We found no public record that San Francisco has completed the move.', sources: [] },
      ],
    },

    // An item's optional `evidence` is one sentence pointing at the dashboard view that shows the
    // problem. Leave it out where the dashboard has no such view.
    recommendations: {
      title: 'Our recommendations',
      items: [
        { title: 'Code every offense to NIBRS.', text: "Shared codes are what make cities comparable. San Diego and Los Angeles now publish them; San Francisco's own categories had to be matched to ours by hand." },
        { title: 'One offense per row, one value per cell.', text: "Los Angeles's packed offense cells and San Diego's joined statutes both needed regular expressions to take apart. A separate column for each field removes that step for every researcher who uses the data." },
        { title: 'Count offenses, not victims.', text: 'Publish one row per offense and give the number of victims as a column, so a burglary with two victims counts once. Los Angeles\'s NIBRS file now does this; its older file put up to four crimes on one report\'s row.' },
        { title: 'Publish when and where.', text: "Give the time of day in its own column and coordinates at the block or intersection level. San Diego's missing times removed a whole dimension from our comparisons.", evidence: "In the dashboard: [Hour of day on the Compare tab](dashboard.html#compare) has no San Diego line." },
        { title: 'Publish every offense type, or say what is left out.', text: "Los Angeles's 2020 to 2024 file leaves out most offenses without a victim, so most drug and public-order offenses before its 2024 switch are missing, and San Francisco's file holds very few sex offenses. A gap like either one should be stated in the dataset itself.", evidence: 'In the dashboard: [Society crimes per 100,000 residents](dashboard.html?crimes=Society&measure=rate#compare), where the Los Angeles numbers carry an undercount warning.' },
        { title: 'Keep formats stable, and document every change.', text: 'Use one date format, keep column names from one export to the next, and publish a note when the records system changes, as Los Angeles did in March 2024.' },
        { title: "Follow San Francisco's publishing model into the NIBRS era.", text: "As of the latest public records, San Francisco is still not fully NIBRS-compliant, but its data was the most carefully published of the three: clean fields, a time and a place on nearly every row, and a layout unchanged since 2018. Every city's data would improve by adopting those standards, and with NIBRS codes added, that is the baseline we would recommend to any department making the move." },
      ],
      signature: 'Bad Data Analytics · BDA/GEOG 594, San Diego State University · Fall 2026',
    },

    // Numbered in this order; the timeline's events cite them by number.
    sources: {
      title: 'Sources',
      list: [
        { label: 'FBI: SRS to NIBRS, the path to better UCR data', url: 'https://le.fbi.gov/cjis-division/cjis-link/srs-to-nibrs-the-path-to-better-ucr-data' },
        { label: 'FBI: UCR Program Quarterly, February 2021', url: 'https://le.fbi.gov/file-repository/ucr-program-quarterly-february-2021.pdf' },
        { label: 'City of San Diego Open Data Portal: Police NIBRS', url: 'https://data.sandiego.gov/datasets/police-nibrs/' },
        { label: 'City of San Diego: 2025 Annual Crime Statistics Report', url: 'https://www.sandiego.gov/sites/default/files/2026-03/2025-annual-crime-statistics-report.pdf' },
        { label: 'SANDAG: Crime in the San Diego Region, 2024', url: 'https://www.sandag.org/-/media/SANDAG/Documents/PDF/data-and-research/criminal-justice-and-public-safety/criminal-justice-research-clearinghouse/cj-bulletin/cj-bulletin-2024-crime-in-the-san-diego-region-2025-08-18.pdf' },
        { label: 'DataSF: Police Department Incident Reports, 2018 to Present', url: 'https://data.sf.gov/Public-Safety/Police-Department-Incident-Reports-2018-to-Present/wg3w-h783' },
        { label: 'DataSF: Police Department Incident Reports, Historical 2003 to May 2018', url: 'https://data.sf.gov/Public-Safety/Police-Department-Incident-Reports-Historical-2003/tmnf-yvry/about_data' },
        { label: 'City of Los Angeles: LAPD NIBRS Offenses Dataset', url: 'https://data.lacity.org/Public-Safety/LAPD-NIBRS-Offenses-Dataset-2024-to-2025/y8y3-fqfu' },
        { label: 'Crosstown LA: Public access to Los Angeles crime data begins to go dark (March 2024)', url: 'https://xtown.la/2024/03/27/los-angeles-crime-data/' },
        { label: 'City and County of San Francisco: Budget and Performance presentation, March 2024', url: 'https://sf.gov/sites/default/files/2024-03/B&P%20Presentation%2003.29.24_0.pdf' },
        { label: 'City and County of San Francisco: Civil Service Commission item, December 2025', url: 'https://media.api.sf.gov/documents/12-15-25_Item_13_Review_of_Request_for_PSC_DHRPSC0005938_-_v0.01_Police_Department.pdf' },
        { label: 'City of Los Angeles: Crime Data from 2020 to Present', url: 'https://data.lacity.org/d/2nrs-mtv8' },
      ],
    },
  },
};
