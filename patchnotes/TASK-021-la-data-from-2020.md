# Patch notes: comparisons from 2020, with Los Angeles from two LAPD files
Task TASK-021 · 2026-12-10

## For users
- **Every comparison now starts on January 1, 2020** (was January 1, 2025). The dashboard's date range, the home page findings and the About page totals cover 2020 to the latest data.
- **Los Angeles comes from two LAPD files.** "Crime Data from 2020 to Present" covers LAPD's older records system, and the "LAPD NIBRS Offenses Dataset" covers NIBRS from March 2024. LAPD moved its reports between them during 2024, so the dashboard joins them report by report. Monthly LA totals stay near 19,000 to 21,000 through 2024, with no gap and no double count.
- **The "LAPD NIBRS Victims" file is no longer used.** The NIBRS Offenses file counts each offense once, whatever the number of victims, and includes offenses without a victim, such as drug offenses.
- **LA's Society and Other numbers are still dimmed and flagged,** for an updated reason: LA's records before its 2024 NIBRS switch leave out most offenses without a victim. Even from 2025, those groups are 17% of LA's crimes against 39% of San Diego's.
- **LA's categories shift across 2024.** LAPD called NIBRS a new baseline. Between 2023 and 2025, for example, LA's drug offenses go from almost none to 19 a day, and All Other rises 81%. Compare LA categories across 2024 with care.
- **LA's Fraud & Financial counts spike on the 1st of each month before 2025,** because the older file dates most identity thefts to the 1st.
- **The Recommendations page describes the files the site now uses.**
  - The scorecard, the Los Angeles sample rows (the same case, now one row per offense), the "Our view" paragraph on Los Angeles, two recommendations and the timeline's comparison window were updated.
  - Opinions and the other cities' text are unchanged.
- **The About page lists both LAPD files as sources.** Its totals, coverage, methodology steps and limitations follow the new data.

## For editors
- **New raw files:** `backend/data/raw/la/Crime_Data_from_2020_to_2024_<date>.csv` and `LAPD_NIBRS_Offenses_Dataset_<date>.csv`. The newest of each is used.
- **`cities/la.py`:**
  - `clean_old` turns each crime code on a report (`Crm Cd 1` to `4`) into one offense.
  - `clean_nibrs` reads one offense per row. It takes a blank `NIBR Code` from the description, and reads the old LAPD codes still used on about 1,400 rows.
  - A case in both files (1,064) is kept from the older file only.
- **`lookups/la_local_codes.csv`:**
  - It gains 97 codes from the older file and a `needs_review` column. Every new row is marked `yes`. Its category was drafted to match the closest NIBRS offense in `nibrs_offenses.csv`. Please review these rows.
  - Eleven codes appear only as extra codes and have no description in the source. They map to All Other.
- **Database:**
  - `la_victims` is gone from the database and the layout.
  - `SHARED_WINDOW_START` in `load.py` is `2020-01-01`.
- **New LA checks:**
  - Every raw case is present, and every NIBRS offense appears once.
  - No case mixes the two files.
  - Victim-shot flags match the raw data.
  - `check` prints LA's monthly split across 2024.
- **`export`:**
  - `zip_codes.geojson` keeps only ZIPs inside a city's map box. The maps never drew the others, and they took 4 MB.
  - `compatibility_report.md` and `socioeconomic.csv` are always written with UTF-8 and LF line endings. Before, a Windows run crashed on the report's arrows.
- **`source_samples.json`:** LA is sampled from the NIBRS file. `packed_offense_cells` is renamed `packed_offense_fields`: offense cells that pack a statute, legal code, class, description and NIBRS code.
- **Bundle size:** `frontend/data/` is about 22 MB raw and about 3 MB compressed. The README limit is now 25 MB.
- **About page counts:** `COMPARABLE_OFFENSES` and `stats.total` in `about/about-content.js` were updated from the new compatibility report.
