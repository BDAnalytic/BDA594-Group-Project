# crime.db: Data Contract

This is the reference for building the website on top of the crime database. `crime-pipeline load` writes the database to `backend/data/crime.db`. It is a single SQLite file of about 1.3 GB, rebuilt from scratch on every load.

The static website doesn't open the database. It reads the small files that `crime-pipeline export` writes to `frontend/data/`; see [Web export](#web-export-frontenddata).

Every source dataset, with its publisher, link and date, is listed in the root README's [data sources and citations](../README.md#data-sources-and-citations).

**Stability promise:** later pipeline stages may **add** tables and columns. Existing table and column names will not be renamed or removed without updating this file. See the [change log](#change-log) for what changed and when.

## Connecting from TypeScript

Open the file **read-only**. The website never writes to it.

```ts
import Database from "better-sqlite3";

// Path from the repo root; consider reading it from an env var such as CRIME_DB_PATH.
const db = new Database("backend/data/crime.db", { readonly: true, fileMustExist: true });

const monthly = db.prepare(`
  SELECT city, substr(occurred_date, 1, 7) AS month, crime_group, SUM(offense_count) AS offenses
  FROM daily_counts
  WHERE is_crime = 1 AND possible_duplicate = 0 AND occurred_date >= ?
  GROUP BY city, month, crime_group
  ORDER BY month, city
`).all("2020-01-01");
```

Kysely and Drizzle both support SQLite through `better-sqlite3` if you want typed queries.

## Conventions

| Kind | Format | Example |
|---|---|---|
| Dates | ISO text, sorts correctly as text | `'2025-03-14'` |
| Times | `HH:MM`, 24-hour, Pacific time | `'17:03'` |
| Flags | `INTEGER` 1 / 0 | `is_crime = 1` |
| Missing | `NULL` means the city or row doesn't have this value | SD has no `occurred_time` |
| City names | `'Los Angeles'`, `'San Diego'`, `'San Francisco'` | |

## Which table to use

| Need | Use |
|---|---|
| Charts: counts over time, by city, category or division | **`daily_counts`** (fast, about 1.3M rows) |
| City-to-city comparisons | **`comparable_offenses`** view, or `daily_counts` filtered the same way |
| Category names, groups, display order, descriptions | **`crime_categories`** |
| Row-level detail: maps, tables, drill-downs | `offenses` |
| LA area names, numbers, bureaus, map center points | `lapd_areas` |
| NIBRS code → description, category, flags | `nibrs_offenses` |
| When and from what files the database was built | `metadata` |

## Crime categories: the shared classification

Every row in every city has a `crime_category` and a `crime_group`. **Use these for any city-to-city comparison**; the `nibrs_*` and `source_*` columns are city-specific.

| `crime_group` | `crime_category` values (in `sort_order`) |
|---|---|
| Violent | Homicide · Sex Offense · Robbery · Aggravated Assault · Simple Assault · Kidnapping & Trafficking |
| Property | Burglary · Theft · Fraud & Financial · Vandalism & Arson |
| Vehicle | Motor Vehicle Theft · Theft from Vehicle |
| Society | Drugs · Weapons · Public Order |
| Other | All Other (warrants, traffic arrests, uncategorized) |
| Non-Crime | Non-Crime (lost property, missing persons, recovered vehicles…); `is_crime = 0` |

The `crime_categories` table has each category's group, `sort_order` (use it for chart ordering and legends) and a one-line `description` (good for tooltips).

How each city is mapped: LA and SD by NIBRS code; LA's older LAPD codes by code; SF by its own category and subcategory. The mappings are CSV files in `backend/pipeline/crime_pipeline/lookups/`.

## Default filters for honest comparisons

Apply all three filters unless a chart is specifically about the excluded rows.

1. **`is_crime = 1`:** excludes non-crime reports: 196k SF rows and 58k LA rows, most of them LAPD code 998 (property or evidence) listed as an extra code on a report.
2. **`possible_duplicate = 0`:** SF sometimes files a later report that repeats an earlier one (43k rows).
3. **`occurred_date >= shared_window_start`:** the first date all three cities' files cover. Earlier rows are old crimes reported late. Read the date from `metadata` (currently `2020-01-01`).

The `comparable_offenses` view applies all three.

## Tables

### `offenses`: one row per offense, all cities (3.26M rows)

What one row means differs slightly by city. LA: one crime code on a report (2020–2024 file) or one NIBRS offense (NIBRS file). SD: one NIBRS offense. SF: one offense code on one report. A case or incident can therefore have several rows. Count `DISTINCT case_id` for incidents.

The LA / SD / SF columns show how often each column is filled.

| Column | Type | Meaning | LA | SD | SF |
|---|---|---|---|---|---|
| `city`, `county`, `county_fips` | text | Where. `county_fips` joins to census data. | ✓ | ✓ | ✓ |
| `source_row_id` | text | Unique within a city | ✓ | ✓ | ✓ |
| `case_id` | text | Groups the offenses of one case or report | ✓ | ✓ | ✓ |
| `sf_incident_number` | text | SF incident number. Not unique; has placeholder values. | | | ✓ |
| `occurred_date` | text | Date the crime occurred | ✓ | ✓ | ✓ |
| `occurred_time` | text | Time it occurred | ✓ | — | ✓ |
| `reported_date`, `reported_time` | text | When it was reported | date 99% | — | ✓ |
| `approved_at` | text | When the report was approved | | ✓ | |
| `crime_category` | text | Shared category, e.g. `Robbery` (see above) | ✓ | ✓ | ✓ |
| `crime_group` | text | Shared group, e.g. `Violent` | ✓ | ✓ | ✓ |
| `nibrs_code` | text | FBI NIBRS offense code, e.g. `13B` | 33% (NIBRS file) | ✓ | — |
| `nibrs_description` | text | e.g. `Simple Assault` | 33% | ✓ | — |
| `nibrs_category` | text | FBI category, e.g. `ASSAULT OFFENSES` | 33% | ✓ | — |
| `nibrs_group` | text | `A` (major) / `B` (minor) | 33% | ✓ | — |
| `crime_against` | text | `Person` / `Property` / `Society` (empty for Group B) | 30% | 79% | — |
| `is_violent`, `is_property` | int | FBI violent / property crime flags | 33% | ✓ | — |
| `source_offense_code` | text | The city's own code. LA: the statute, else the LAPD crime code. | ✓ | ✓ | ✓ |
| `source_offense_description` | text | The city's own description | ✓ | ✓ | ✓ |
| `source_offense_category` | text | The city's own category | — | ✓ | ✓ |
| `source_offense_subcategory` | text | | — | — | ✓ |
| `source_offense_text` | text | Original unparsed offense text | ✓ | ✓ | — |
| `statute`, `legal_code`, `offense_class` | text | e.g. `459`, `PC`, `F` (felony / `M` misdemeanor / `I` infraction). `ZZ` = warrant. | 33% (NIBRS file) | 94% / 94% / 79% | — |
| `is_crime` | int | 0 when `crime_group = 'Non-Crime'` | ✓ | ✓ | ✓ |
| `possible_duplicate` | int | 1 if the row repeats an earlier SF report | ✓ (0) | ✓ (0) | ✓ |
| `case_status` | text | e.g. `Open`, `Cleared by Arrest`. LA's two files use different wording. | ✓ | — | ✓ |
| `police_division` | text | LAPD area (21) / SDPD division (9) / SFPD district (10) | ✓ | ✓ | 94% |
| `police_division_number` | int | LAPD area number (1–21) / SDPD division number | ✓ | ✓ | — |
| `police_bureau` | text | LAPD bureau: `Central` / `South` / `Valley` / `West` | ✓ | | |
| `service_area`, `beat` | text | SDPD sub-areas | | ✓ | |
| `neighborhood` | text | Neighborhood name | — | ✓ | 95% |
| `zip` | text | 5-digit ZIP. SD: from the address. SF: Census ZIP area (ZCTA) containing the coordinates. | — | 99% | 94% |
| `latitude`, `longitude` | real | Coordinates. **LA: the area's center point, not the crime's published location.** | ✓ (approx.) | 98% | 95% |
| `location_is_approximate` | int | 1 if coordinates are an area center point, not an address | ✓ (1) | ✓ (0) | ✓ (0) |
| `victim_count` | int | Victims of this offense. No current source fills it. | — | | |
| `total_victim_count` | int | Victims in the whole case | 33% (NIBRS file) | | |
| `any_victim_shot` | int | 1 if any victim of this offense was shot | 33% (NIBRS file) | | |

Key: ✓ = filled for all or nearly all rows, a percentage = partly filled, — = the city doesn't have it, blank = not applicable.

**Mapping LA:** every LA row in an area has the same coordinates. Don't plot LA rows as individual points. Aggregate by `police_division` and draw one marker or shaded area per LAPD area. The web export has the area polygons (`lapd_divisions.geojson`).

### `daily_counts`: pre-aggregated for charts

One row per `city × occurred_date × police_division × crime_group × crime_category × offense_category × is_crime × possible_duplicate`.

| Column | Meaning |
|---|---|
| `offense_count` | Number of offense rows. **Safe to `SUM`.** |
| `case_count` | Distinct cases within this row's group. **Don't `SUM` across categories**: one case with two offense types counts in both. |
| `crime_group`, `crime_category` | Shared classification. Use these to compare cities. |
| `offense_category` | Each city's own grouping: NIBRS category for LA and SD, SFPD category for SF. For single-city drill-downs. |

### `comparable_offenses` (view)

`offenses` with the three default filters applied. It has the same columns as `offenses`.

### `crime_categories`: the shared categories (17 rows)

`crime_category`, `crime_group`, `sort_order`, `description`.

### `lapd_areas`: LAPD's 21 areas

`area_number` (1–21), `area_name` (matches `offenses.police_division`), `area_full_name` (e.g. `North Hollywood` for `N Hollywood`), `bureau`, `center_latitude`, `center_longitude`. Center points are the average location of each area's 2020–2024 crimes, from LAPD's "Crime Data from 2020 to Present" dataset. Bureaus were checked against lapdonline.org.

### `nibrs_offenses`: NIBRS code reference (64 codes)

`nibrs_code`, `nibrs_description`, `nibrs_category`, `nibrs_group`, `crime_against`, `is_violent`, `is_property`, `crime_category`. `is_violent` and `is_property` follow the FBI's definitions. Violent: murder, rape, robbery, aggravated assault. Property: burglary, larceny, motor vehicle theft, arson.

### `metadata`

Key/value pairs: `built_at`, `pipeline_version`, `shared_window_start`, the source file names, and row counts per city.

## Known limitations

- **LA's 2020–2024 records leave out most offenses without a victim.** LAPD's older Crime Data file has 4 to 6 drug offenses a year in 2020–2023; its NIBRS file has 6,893 in 2025 (SD: 7,680). Even from 2025, Society and Other make up 17% of LA's crimes against 39% of SD's. **Compare cities on the Violent, Property and Vehicle groups; treat Society and Other comparisons involving LA as unreliable.**
- **LA joins two systems in 2024.** LAPD moved reports to NIBRS gradually from March to December 2024, so each LAPD file holds part of 2024 (`check` prints the monthly split; the combined totals stay near 19–21k a month). The older file counts each crime code on a report as an offense and maps it by `lookups/la_local_codes.csv`; the NIBRS file counts NIBRS offenses. LAPD called NIBRS a new baseline, so compare LA categories across 2024 with care. A case in both files (about 1,000) is kept from the older file only.
- **LA locations are area-level only.** Both LAPD files publish block addresses and coordinates, but the pipeline places LA crimes by area: `latitude`/`longitude` are area center points and `zip` is empty.
- **SF district and ZIP come from coordinates**, so the 5% of SF rows without coordinates have neither. About 0.2% of located rows (mostly the Presidio, which is federal land) fall outside every SFPD district. SFPD redrew its districts on 2026-10-01; each crime uses the map in effect on its `occurred_date` (`metadata.sf_districts_redrawn`).
- **SD has no time of day.** Hour-of-day charts can only cover LA and SF.
- **SF isn't NIBRS-coded.** Compare SF to LA and SD with `crime_category` / `crime_group`, not the `nibrs_*` columns.
- **SF reports very few sex offenses** (80 in 2025, versus 2,564 in LA and 845 in SD). That probably reflects what SF publishes, not less crime. Avoid drawing conclusions from SF's sex offense numbers.
- **Different reporting practices.** Cities record and classify offenses differently. Per-capita rates (via `county_fips` and census population) are fairer than raw counts.
- **LA's older file dates most identity thefts to the 1st of a month** (in 2022, 3,832 of them), so LA's Fraud & Financial counts spike on the 1st until LAPD's 2024 switch. Daily peaks and day-of-month patterns for LA before 2025 reflect that dating, not crime.
- **175 LA rows have occurrence dates before 2000**, the earliest in 1800. These are old crimes reported late, and the shared window excludes them.

## Example queries

```sql
-- Monthly offenses per city and crime group, comparable window
SELECT city, substr(occurred_date, 1, 7) AS month, crime_group, SUM(offense_count) AS offenses
FROM daily_counts
WHERE is_crime = 1 AND possible_duplicate = 0
  AND occurred_date >= (SELECT value FROM metadata WHERE key = 'shared_window_start')
GROUP BY city, month, crime_group ORDER BY month, city;

-- 2025 offenses by shared category, one column per city, in display order
SELECT c.crime_group, c.crime_category,
       SUM(CASE WHEN d.city = 'Los Angeles'   THEN d.offense_count END) AS la,
       SUM(CASE WHEN d.city = 'San Diego'     THEN d.offense_count END) AS sd,
       SUM(CASE WHEN d.city = 'San Francisco' THEN d.offense_count END) AS sf
FROM daily_counts AS d JOIN crime_categories AS c USING (crime_category)
WHERE d.is_crime = 1 AND d.possible_duplicate = 0
  AND d.occurred_date BETWEEN '2025-01-01' AND '2025-12-31'
GROUP BY c.crime_group, c.crime_category ORDER BY c.sort_order;

-- LA 2025 violent crime by area, with map points
SELECT a.area_number, a.area_full_name, a.bureau, a.center_latitude, a.center_longitude,
       SUM(d.offense_count) AS violent_offenses
FROM daily_counts AS d JOIN lapd_areas AS a ON a.area_name = d.police_division
WHERE d.city = 'Los Angeles' AND d.crime_group = 'Violent'
  AND d.occurred_date BETWEEN '2025-01-01' AND '2025-12-31'
GROUP BY a.area_number ORDER BY violent_offenses DESC;

-- Map points for SF vehicle theft in a date range
SELECT latitude, longitude, occurred_date, source_offense_description
FROM comparable_offenses
WHERE city = 'San Francisco' AND crime_category = 'Motor Vehicle Theft'
  AND occurred_date BETWEEN '2025-06-01' AND '2025-06-30' AND latitude IS NOT NULL;
```

## Web export: `frontend/data/`

`crime-pipeline export` turns `crime.db` into small static files for the website, which never opens the database. The files are committed to git. Rerun `export` after `load` to refresh them.

Every count covers comparable offenses only: the three [default filters](#default-filters-for-honest-comparisons). Cities are codes: `LA`, `SD`, `SF`. A `null` `zip` or `division` means the offenses have no such geography. Those rows are kept, so each count file adds up to the city's total. `hourly_counts.json` is the exception: it leaves out offenses without a time. JSON files are flat arrays of objects unless noted.

| File | One entry per | Fields |
|---|---|---|
| `zip_monthly.json` | city × month × ZIP × crime category | `city`, `month` (`'2025-01'`), `zip`, `category`, `count`. Built from `offenses`, because `daily_counts` has no ZIP. LA rows all have `zip: null`. |
| `division_monthly.json` | city × month × police division × crime category | `city`, `month`, `division`, `category`, `count`. Built from `daily_counts`. |
| `daily_counts.json` | city × day × crime category | `city`, `date` (`'2025-01-01'`), `category`, `count`. Built from `daily_counts`. Per city it adds up to the same total as `zip_monthly.json`. Days with no offenses in a category have no row. |
| `hourly_counts.json` | city × hour of day × crime group | `city`, `hour` (integer, 0–23, Pacific), `group`, `count`. Built from `offenses`. LA and SF only: SD has no time of day, and offenses without a time are left out. |
| `city_population.json` | city × year | `city`, `year` (2020–2025), `population`. Copied from `pipeline/crime_pipeline/lookups/city_population.csv`: Census Bureau Vintage 2025 city population estimates as of July 1 (`sub-est2025_6.csv`, the file `notebooks/PerCapitaRates.ipynb` uses). The denominator for offenses per 100,000 residents. There is no 2026 estimate yet, so use 2025 for 2026. |
| `crime_categories.json` | shared category | `category`, `group`, `order`, `description` |
| `lapd_areas.json` | LAPD area | `number`, `name` (matches `division`), `full_name`, `bureau`, `lat`, `lon` |
| `metadata.json` | (one object) | `exported_at`, `database_built_at`, `pipeline_version`, `shared_window_start`, and `cities`: a list of `city`, `name`, `first_date`, `last_date`, `bounds` (the map box, `[[south, west], [north, east]]`) |
| `socioeconomic.csv` | ZIP × year | The rows of `backend/data/census/ca_socioeconomic_2018_present.csv` for ZIPs in the SD or SF data: `Year`, `Zip_Code`, `Total_Population`, `Median_Household_Income`, `Median_Home_Value`, `Below_Poverty_Level`, `Poverty_Rate` |
| `zip_codes.geojson` | ZIP polygon | Features of `backend/data/boundaries/ca/ca_zip_codes.geojson` for ZIPs in the SD or SF data, keyed by `properties.ZIP_CODE`. SF ZIPs missing from that file come from the SF Census ZCTA file. `properties.city` is the city whose map box the polygon overlaps, or `null` for out-of-area ZIPs. `properties.name` is the area name shown beside the ZIP code: the neighborhood from `lookups/zip_names.csv`, else the postal name (`PO_NAME`, such as Chula Vista), else `null`. |
| `sfpd_districts.geojson` | SFPD district | `boundaries/sf/sfpd_districts_current.geojson`, unchanged. `properties.district` is upper case; title-case it to match `division`. |
| `lapd_divisions.geojson` | LAPD area polygon (21) | `boundaries/la/lapd_divisions.geojson`, simplified to about 10 m and rounded to 5 decimal places. Properties: `area_number`, `area_name` (matches `division`), `area_full_name`, `bureau`. |
| `lapd_area_socioeconomic.json` | LAPD area (21) | `area_number`, `area_name` (matches `division`), `year` (latest census year used), `population`, `below_poverty`, `poverty_rate` (percent), `median_household_income`, `median_home_value`. **Estimates**, not census counts: see below. Missing values are `null`. |
| `area_profiles.json` | area inside a city | `city`, `area` (a ZIP code for SD and SF, an `area_name` for LA), `name` (the ZIP's `properties.name`, or the LAPD area name), the fields of `lapd_area_socioeconomic.json` from `year` on, and `square_miles` (from the polygon, rounded to 0.01). SD and SF rows are the ZIPs in `zip_codes.geojson` tagged with the city whose postal name (`PO_NAME`) is the city's: San Diego, La Jolla or San Ysidro for SD, San Francisco for SF. SF ZIPs filled from the ZCTA file have no postal name and count. LA rows are the 21 LAPD areas with their estimates. The home page compares areas with their city from these rows. |
| `county_outlines.geojson` | California county (58) | A FeatureCollection whose features have only `properties.name` (such as `San Diego County`), from `boundaries/ca/ca_counties.geojson`. Shapes are simplified to about 1 km and rounded to 3 decimals (about 100 m), so the file stays near 50 KB. The home page draws them as its banner backdrop. |
| `source_samples.json` | (one object) | `samples`: for `LA`, `SD` and `SF`, the raw export's `file` name, its `columns` and `rows`, copied exactly as published with blank cells as `""`. The rows are fixed in `source_samples.py`: LA case 25001957 (its two offense rows, from the NIBRS file), SD row 3293808_23C and SF row 160046906224, all property crimes. `quality`: per city, `rows` and the percentages `with_time` and `with_coordinates` over every raw row; LA adds `cases` and `packed_offense_fields` (offense cells packing a statute, legal code, class, description and NIBRS code), SD adds `packed_code_sections`. Read from `backend/data/raw/`, so `export` needs the raw exports. |
| `compatibility_report.md` | (report) | Per city: ZIPs and divisions in the data versus the files above, and offenses with no usable geography. Also compares the summed LAPD area population estimates with the Census city population. |

Months are complete except the last one in each city; check `last_date` in `metadata.json`.

**LAPD area estimates.** LA crimes have no address or ZIP, so census values per LAPD area are estimated from the ZIP data. Each ZIP polygon in `ca_zip_codes.geojson` that overlaps an area contributes the fraction of its area inside the area (`intersection area / ZIP area`). Population and below-poverty counts are the sums of each ZIP's value times that fraction. Median household income and median home value are averages of the ZIP medians, weighted by the population each ZIP contributes. The poverty rate is `below_poverty / population`, counting only ZIPs that have both values. Each ZIP uses its latest year in `ca_socioeconomic_2018_present.csv`; negative or empty values in that file mean no Census estimate and are skipped. A field is `null` when no overlapping ZIP has the value, so `null` means unknown and `0` means a measured zero. The estimates assume people are spread evenly across each ZIP, so treat them as approximate. `export` prints how the 21 estimates add up against the Census city population for the same year.

`export` exits with code 1 when a San Francisco ZIP or police district, or an LAPD area, in the data has no polygon, or when an LAPD area has no estimated population. San Diego ZIPs without a polygon (PO boxes, out-of-area addresses) are listed in the report but don't fail the step.

## Change log

**Web export: source samples**
- Added `source_samples.json` to the `frontend/data/` bundle: real rows from each raw export and simple quality counts for the Recommendations page. `export` now reads the raw exports too.

**Web export: county outlines**
- Added `county_outlines.geojson` to the `frontend/data/` bundle: simplified California county outlines for the home page banner. Other files and `crime.db` are unchanged.

**Web export: area profiles and ZIP names**
- Added `area_profiles.json` to the `frontend/data/` bundle: census figures and square miles for each city's own ZIPs and LAPD areas.
- `zip_codes.geojson` features gain `properties.name`, from the new `lookups/zip_names.csv`. Other files and `crime.db` are unchanged.

**Web export: ZIP rows by category**
- `zip_monthly.json` rows are now by category instead of group; the `group` field is gone. Look up a row's group from `crime_categories.json`. `crime.db` is unchanged.

**Web export: LAPD area polygons and estimates**
- Added `lapd_divisions.geojson` and `lapd_area_socioeconomic.json` to the `frontend/data/` bundle, from the new `backend/data/boundaries/la/lapd_divisions.geojson` (written by `crime-pipeline fetch-boundaries`). `crime.db` is unchanged.
- The compatibility check now matches LA areas against the division polygons instead of the `lapd_areas` center points. `export` fails when an LAPD area has no polygon or no estimated population.

**Web export: daily, hourly and population files**
- Added `daily_counts.json`, `hourly_counts.json` and `city_population.json` to the `frontend/data/` bundle, and the `city_population.csv` lookup. `crime.db` is unchanged.

**Web export**
- Added `crime-pipeline export` and the `frontend/data/` bundle. `crime.db` is unchanged.

**1.0.0: repo restructure**
- The database moved to `backend/data/crime.db`. Its contents are unchanged: tables, columns and values are identical to stage 3.

**Stage 3: SF geography**
- SF rows now have `police_division` (one of 10 SFPD districts, matched by coordinates and date) and `zip` (2020 Census ZIP area).
- Added `metadata` keys `source_sf_boundaries` and `sf_districts_redrawn`.

**Stage 2: shared categories and lookups**
- Added `crime_category`, `crime_group` and `police_bureau` to `offenses`, and `crime_group` and `crime_category` to `daily_counts`.
- Added the `crime_categories` and `lapd_areas` tables. `nibrs_offenses` is now a curated list (64 codes, was 59) with a `crime_category` column.
- LA rows now have `police_division_number`, `police_bureau` and approximate `latitude`/`longitude`, with `location_is_approximate = 1`.
- `is_crime` now comes from the shared classification for every city. That turned 211 LA rows (old LAPD non-crime codes) and 308 SF "Suspicious Occ" rows to 0.
- `is_violent` / `is_property` now follow the FBI definitions for every row. In SD, motor vehicle theft is now always `is_property = 1` (SD's source was inconsistent) and arson is now `is_property = 1`.
- 36 LA rows with NIBRS codes `26E` / `40C` now have NIBRS details.

**Stage 1:** initial database.
