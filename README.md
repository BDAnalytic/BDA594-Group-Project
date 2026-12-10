# BDA594-Group-Project

**Bad Data Analytics (BDA 594):** comparing reported crime across **Los Angeles**, **San Diego** and **San Francisco**, using each city's open crime data together with U.S. Census socioeconomic data.

## Repository layout

```
├─ backend/     data pipeline (Python) + datasets → builds backend/data/crime.db
│  ├─ pipeline/      cleaning and standardizing code
│  ├─ data/          raw/, cleaned/, standardized/ datasets (not in git)
│  ├─ notebooks/     original data exploration
│  └─ DATA_CONTRACT.md   what's in crime.db, for the website
├─ frontend/    static site (HTML, JavaScript, CSS): home page, dashboard.html, recommendations.html, about.html + data/ exported from crime.db
└─ docs/        project proposal, the UI modernization plan and its implementation report
```

Open this folder (`BDA594-Group-Project/`) in VS Code. The shared `.vscode/settings.json` points Python and notebooks at `backend/.venv`.

## Quick start

1. **View the site.** The website's data is already in `frontend/data/`, so this needs only Python 3 and an internet connection (the page loads Leaflet, Plotly, Google Fonts and map tiles from CDNs):

   ```bash
   git clone https://github.com/ChristianByars/BDA594-Group-Project.git
   cd BDA594-Group-Project/frontend
   python3 serve.py        # Windows: python serve.py
   ```

   This serves the site at <http://localhost:8000> and opens its home page in your browser. Press Ctrl+C to stop. Browsers block the page's data requests when a page is opened as a file, so always use the server. The home page shows a finding each from the Compare, Statistics and Map tabs and links to the dashboard (`frontend/dashboard.html`). The **Lessons & Recommendations** button opens `frontend/recommendations.html`, the team's view of the three datasets and how police departments should publish crime data. The **About** button opens `frontend/about.html`, which describes the project's motivation, methodology, data sources, limitations, team and course; its text lives in `frontend/about/about-content.js`. See [frontend/README.md](frontend/README.md).

2. **Rebuild the database (optional).** Only needed to refresh `frontend/data/` from new raw exports. Follow [backend/README.md](backend/README.md):

   ```bash
   cd backend
   uv venv && uv pip install -e ".[dev,notebook]" && source .venv/bin/activate
   # put the raw city exports in backend/data/raw/ (see backend/data/README.md)
   crime-pipeline all
   ```

   `crime-pipeline all` ends by exporting the website's data to `frontend/data/`.

## Data at a glance

| City | Source | Coverage | Location detail |
|---|---|---|---|
| Los Angeles | LAPD NIBRS Victims | Mar 2024 – present (full volume from Jan 2025) | 21 LAPD areas |
| San Diego | SDPD NIBRS offenses | 2020 – present | Coordinates, ZIP, 9 divisions |
| San Francisco | SFPD Incident Reports | 2018 – present | Coordinates, ZIP, 10 districts |

All three are mapped onto 17 shared crime categories in six groups: Violent, Property, Vehicle, Society, Other and Non-Crime. See [the data contract](backend/DATA_CONTRACT.md) for details and known limitations.

## Data sources and citations

Every external dataset and service the project uses. The folder READMEs list the subset each folder uses.

| Dataset or service | Publisher | Link | Date or vintage | What the project uses it for |
|---|---|---|---|---|
| LAPD NIBRS Offenses Dataset | Los Angeles Police Department, via the City of Los Angeles open data portal | [y8y3-fqfu](https://data.lacity.org/d/y8y3-fqfu) | Mar 2024 – present; export of 2026-12-09 | Los Angeles crimes from LAPD's 2024 move to NIBRS on: one row per offense |
| Police NIBRS crime offenses | San Diego Police Department, via the City of San Diego open data portal | [data.sandiego.gov](https://data.sandiego.gov/datasets/police-nibrs/) | 2020 – present; yearly files `pd_nibrs_2020_datasd.csv` to `pd_nibrs_2026_datasd.csv` | San Diego crimes, with address ZIP, coordinates and police division |
| Police Department Incident Reports: 2018 to Present | San Francisco Police Department, via DataSF | [data.sf.gov](https://data.sf.gov/d/wg3w-h783) | 2018 – present; export of 2026-12-09 | San Francisco crimes, with coordinates for district and ZIP matching |
| SFPD police district boundaries, 2015 to 2026 | San Francisco Police Department, via DataSF | [bj3n-hmgf](https://data.sf.gov/d/bj3n-hmgf) | Districts in effect until 2026-09-30 | Assigns SF crimes before 2026-10-01 to a police district |
| SFPD police district boundaries, current | San Francisco Police Department, via DataSF | [d4vc-q76h](https://data.sf.gov/d/d4vc-q76h) | Districts in effect from 2026-10-01 | Assigns later SF crimes to a district; drawn as outlines on the SF map |
| ZIP Code Tabulation Areas (ZCTA) | U.S. Census Bureau, TIGERweb | [TIGERweb ZCTA layer](https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/PUMA_TAD_TAZ_UGA_ZCTA/MapServer/7) | 2020 Census | Assigns SF crimes to a ZIP from their coordinates; fills SF ZIPs missing from the statewide ZIP file |
| City and town population estimates (`sub-est2025_6.csv`) | U.S. Census Bureau, Population Estimates Program | [sub-est2025_6.csv](https://www2.census.gov/programs-surveys/popest/datasets/2020-2025/cities/totals/sub-est2025_6.csv) | Vintage 2025, July 1 of 2020–2025 | City populations for per-100,000 rates and the LAPD area population check |
| Crime Data from 2020 to Present | Los Angeles Police Department, via the City of Los Angeles open data portal | [data.lacity.org](https://data.lacity.org/d/2nrs-mtv8) | 2020–2024 crimes; frozen since LAPD's move to NIBRS; export of 2026-12-09 | Los Angeles crimes from 2020 until LAPD's move to NIBRS: one row per report, each crime code an offense. Also the center point of each LAPD area in `lapd_areas.csv` (mean of its crime locations) |
| LAPD bureau and area pages | Los Angeles Police Department | [lapdonline.org](https://www.lapdonline.org) | Access date not recorded | Checks which bureau each LAPD area belongs to in `lapd_areas.csv` |
| National Incident-Based Reporting System (NIBRS) offense definitions | Federal Bureau of Investigation, Uniform Crime Reporting Program | [FBI NIBRS](https://www.fbi.gov/how-we-can-help-you/more-fbi-services-and-information/ucr/nibrs) | Version not recorded | Offense codes, descriptions, categories and violent and property flags in `nibrs_offenses.csv` |
| Generalized county boundaries, 1:5,000,000 | U.S. Census Bureau, TIGERweb | [TIGERweb counties layer](https://tigerweb.geo.census.gov/arcgis/rest/services/Generalized_ACS2025/State_County/MapServer/12) | ACS 2025 vintage; downloaded 2026-12-02 | California's county outlines behind the home page banner |
| LAPD reporting district boundaries (LAPD map service, layer 3) | City of Los Angeles, GIS | [maps.lacity.org](https://maps.lacity.org/lahub/rest/services/LAPD/MapServer/3) | Downloaded 2026-11-02 | Merged into the 21 LAPD area polygons for the LA map and the area census estimates |
| California ZIP code polygons (`ca_zip_codes.geojson`) | Likely: California Department of Technology, "CA Zip Code Boundaries", derived from Esri's USA ZIP Code Boundaries (unverified; the field names match) | [data.ca.gov](https://data.ca.gov/dataset/ca-zip-code-boundaries) (likely, unverified) | Not recorded | ZIP shapes for the SD and SF maps, and the ZIP overlay behind the LAPD area estimates |
| ZIP socioeconomic data, 2018–2024 (`ca_socioeconomic_2018_present.csv`) | Likely: U.S. Census Bureau, American Community Survey 5-year estimates by ZIP Code Tabulation Area (unverified; inferred from the columns) | [data.census.gov](https://data.census.gov) (likely, unverified) | 2018–2024 | Population, median household income, median home value and poverty by ZIP, for map hover cards, ZIP rates and the LAPD area estimates |

The last two files came in the original `CaliforniaData/` folder without a recorded source. Their likely sources above are inferred from the files' field names and columns, and they stay marked unverified until the team confirms where they came from. The dashboard's [About page](frontend/about.html) describes every source in this table, with the same two marked likely and unverified.

### Tools and libraries

| Tool | Link | What the project uses it for |
|---|---|---|
| Leaflet 1.9.4 | [leafletjs.com](https://leafletjs.com/) | The Map tab, loaded from the unpkg CDN |
| Plotly.js 3.1.0 | [plotly.com/javascript](https://plotly.com/javascript/) | Trends and Compare charts, loaded from the Plotly CDN |
| Google Fonts: Bebas Neue, Barlow Condensed, JetBrains Mono, Source Sans 3 | [fonts.google.com](https://fonts.google.com/) | Page and chart fonts, loaded from the Google Fonts CDN |
| Esri World Light Gray and World Dark Gray Canvas basemaps | [server.arcgisonline.com](https://server.arcgisonline.com/ArcGIS/rest/services/Canvas) | Base map tiles under the Map tab, for light and dark mode ("Tiles © Esri") |
| uv | [docs.astral.sh/uv](https://docs.astral.sh/uv/) | Creates the backend's Python environment and installs its packages |

The backend's Python packages (pandas, Shapely and certifi, plus pytest, Jupyter and Matplotlib for tests and notebooks) are listed in `backend/pyproject.toml`.

## Team

Matthew Tu (coordinator) · Christian Byars · Sam Jackowski · Renton McGregor

## License

[MIT](LICENSE)
