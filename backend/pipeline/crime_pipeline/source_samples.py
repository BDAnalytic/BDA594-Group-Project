"""Real rows and simple quality counts from each city's raw export, for the website's Recommendations page.

`export` writes them to frontend/data/source_samples.json. The rows are copied exactly as published, so
the page can show what each source looks like before the pipeline touches it. They are property crimes
chosen by ID below; a refresh keeps them, since the exports only add rows. Los Angeles is sampled from
LAPD's NIBRS Offenses export, the file its data comes from since the 2024 switch.
"""

import pandas as pd

from crime_pipeline.cities.la import STATUTE_PATTERN
from crime_pipeline.common import READ_AS_TEXT

# Los Angeles: a non-residential burglary and a vandalism in one case, one row each, every offense cell
# packing statute, legal code, class, description and NIBRS code.
LA_SAMPLE_CASE = "25001957"
# San Diego: a shoplifting report with two statutes in one cell and no geocoded location.
SD_SAMPLE_ID = "3293808_23C"
# San Francisco: a theft from an unlocked vehicle, with time, intersection and coordinates.
SF_SAMPLE_ROW = "160046906224"


def sample(table, rows, file_name):
    """{file, columns, rows}: the table's column names and the chosen rows as published (blank cells as "")."""
    if rows.empty:
        raise ValueError(f"{file_name}: the sample row is missing from the raw export")
    return {"file": file_name, "columns": list(table.columns), "rows": rows.fillna("").values.tolist()}


def percent(mask):
    """The share of True values in mask, as a percentage rounded to 0.1."""
    return round(100 * float(mask.mean()), 1)


def has_coordinates(latitude, longitude):
    """True where both coordinates are present and nonzero."""
    numbers = pd.DataFrame({"lat": pd.to_numeric(latitude, errors="coerce"), "lon": pd.to_numeric(longitude, errors="coerce")})
    return numbers.notna().all(axis=1) & numbers.ne(0).all(axis=1)


def source_samples(paths):
    """{samples: {LA, SD, SF}, quality: {LA, SD, SF}} from the raw exports in paths.raw_dir.

    quality counts every row of each raw export: `rows`, and the percentages `with_time` (a time of
    day is published) and `with_coordinates`. LA adds `cases` (one row per offense, so rows exceed
    cases) and `packed_offense_fields` (rows whose offense cell packs a statute, legal code, class,
    description and NIBRS code); SD adds
    `packed_code_sections` (rows whose code_section joins two or more statutes with "||").
    Raises FileNotFoundError when a raw export is missing and ValueError when a sample row is.
    """
    la = pd.read_csv(paths.la_nibrs, **READ_AS_TEXT)
    if not paths.sd_yearly:
        raise FileNotFoundError(f"No SD exports found in {paths.raw_dir / 'sd'}")
    sd_years = {path.name: pd.read_csv(path, **READ_AS_TEXT) for path in paths.sd_yearly}
    sd = pd.concat(sd_years.values(), ignore_index=True)
    sd_file = next((name for name, year in sd_years.items() if (year["nibrs_uniq"] == SD_SAMPLE_ID).any()), "SD exports")
    sf_file = paths.sf_raw
    sf = pd.read_csv(sf_file, **READ_AS_TEXT)

    sd_statute_counts = sd["code_section"].fillna("").str.count(r"\|\|")
    quality = {
        "LA": {
            "rows": len(la), "cases": int(la["CaseNo"].nunique()),
            "with_time": percent(la["Time OCC"].fillna("").str.strip() != ""),
            "with_coordinates": percent(has_coordinates(la["LAT"], la["LON"])),
            "packed_offense_fields": percent(la["NIBR Description"].fillna("").str.strip()
                                             .str.replace(r"\s+", " ", regex=True).str.fullmatch(STATUTE_PATTERN)),
        },
        "SD": {
            "rows": len(sd),
            "with_time": percent(sd["occured_on"].fillna("").str.contains(":")),
            "with_coordinates": percent(has_coordinates(sd["latitude"], sd["longitude"])),
            "packed_code_sections": percent(sd_statute_counts >= 2),
        },
        "SF": {
            "rows": len(sf),
            "with_time": percent(sf["Incident Time"].fillna("").str.strip() != ""),
            "with_coordinates": percent(has_coordinates(sf["Latitude"], sf["Longitude"])),
        },
    }
    samples = {
        "LA": sample(la, la[la["CaseNo"] == LA_SAMPLE_CASE], paths.la_nibrs.name),
        "SD": sample(sd, sd[sd["nibrs_uniq"] == SD_SAMPLE_ID], sd_file),
        "SF": sample(sf, sf[sf["Row ID"] == SF_SAMPLE_ROW], sf_file.name),
    }
    return {"samples": samples, "quality": quality}
