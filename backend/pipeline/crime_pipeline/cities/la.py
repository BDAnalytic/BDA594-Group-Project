"""Los Angeles: two LAPD exports, joined where LAPD switched records systems in 2024.

  raw/la/Crime_Data_from_2020_to_2024*.csv   old system: one row per report, up to four LAPD crime codes
  raw/la/LAPD_NIBRS_Offenses_Dataset*.csv    NIBRS system: one row per offense

LAPD moved reports to NIBRS gradually from March to December 2024, so both files hold part of 2024 and
neither is complete alone. The pipeline keeps every report from both. A case in both files (about 1,000,
nearly all with the same occurrence date) is kept from the old file only.

The old file's crime codes become one offense each (a report with codes 330 and 740 gives two rows),
which is the closest match to NIBRS counting. Its codes are mapped to the shared categories by
lookups/la_local_codes.csv; NIBRS rows are mapped by NIBRS code.

clean():       raw -> cleaned/la_offenses.csv  one row per offense; la_source names the file it came from
standardize(): cleaned -> the shared layout
"""

import pandas as pd

from crime_pipeline import lookups
from crime_pipeline.common import READ_AS_TEXT, clean_text, finish, iso_date, read_text_csv

OFFENSES_FILE = "la_offenses.csv"

# la_source values.
OLD_SOURCE, NIBRS_SOURCE = "crime_data", "nibrs"

# The old file lists a report's crime codes in these columns, most serious first.
OLD_CODE_COLUMNS = ["Crm Cd 1", "Crm Cd 2", "Crm Cd 3", "Crm Cd 4"]

# NIBR Description: statute - legal code - classification - description - NIBRS code
STATUTE_PATTERN = (
    r"^(?P<statute>.+?)\s+-\s+"
    r"(?P<legal_code>[A-Z]{2,5})\s+-\s+"
    r"(?P<offense_class>[FMI])\s+-\s+"
    r"(?P<description>.+)\s+-\s+"
    r"(?P<nibrs_code>[0-9]{2}[0-9A-Z])$"
)

# Old LAPD crime code - description: about 1,400 NIBRS-file rows still use one, with no NIBRS code.
LOCAL_PATTERN = r"^(?P<local_code>\d{3}[A-Z]?)\s+-\s+(?P<local_description>.+)$"

# LAPD exports have used both: "10/01/2006 12:00:00 AM" and "2006 Oct 01 12:00:00 AM".
DATE_FORMATS = ("%m/%d/%Y %I:%M:%S %p", "%Y %b %d %I:%M:%S %p")

COLUMNS = [
    "la_source", "case_no", "offense_id", "offense_seq", "date_occ", "time_occ", "date_rptd", "area_name",
    "status_desc", "total_victim_count", "any_victim_shot", "offense_entry", "statute", "legal_code",
    "offense_classification", "nibrs_code", "local_offense_code", "offense_description",
]


def parse_dates(values):
    """ISO dates from either LAPD export format."""
    return iso_date(values, DATE_FORMATS[0]).fillna(iso_date(values, DATE_FORMATS[1]))


def parse_times(values):
    """'HH:MM' from LAPD's HHMM times, which may lack zero padding ('0', '930'); invalid times become missing."""
    hhmm = pd.to_numeric(values, errors="coerce").astype("Int64").astype("string").str.zfill(4)
    return (hhmm.str[:2] + ":" + hhmm.str[2:]).where(hhmm.str.fullmatch(r"([01]\d|2[0-3])[0-5]\d", na=False))


def clean_old(raw):
    """The old Crime Data file: one row per report and crime code, codes in order, repeats dropped."""
    codes = raw[OLD_CODE_COLUMNS].copy()
    codes["Crm Cd 1"] = codes["Crm Cd 1"].fillna(raw["Crm Cd"])
    offenses = (
        codes.rename(columns=lambda col: int(col[-1])).stack().rename("code").reset_index()
        .rename(columns={"level_0": "row", "level_1": "position"})
    )
    offenses["code"] = clean_text(offenses["code"])
    offenses = offenses.dropna(subset=["code"]).drop_duplicates(["row", "code"]).sort_values(["row", "position"])
    report = raw.loc[offenses["row"]].reset_index(drop=True)
    offenses = offenses.reset_index(drop=True)

    names = lookups.read("la_local_codes").set_index("local_code")["description"]
    # The report's own description belongs to its main code; other codes take the lookup's description.
    own = offenses["code"].eq(report["Crm Cd"])
    description = clean_text(report["Crm Cd Desc"]).where(own, offenses["code"].map(names))
    seq = offenses.groupby("row").cumcount() + 1

    return pd.DataFrame({
        "la_source": OLD_SOURCE,
        "case_no": report["DR_NO"],
        "offense_id": report["DR_NO"] + "_" + seq.astype(str),
        "offense_seq": seq,
        "date_occ": parse_dates(report["DATE OCC"]),
        "time_occ": parse_times(report["TIME OCC"]),
        "date_rptd": parse_dates(report["Date Rptd"]),
        "area_name": clean_text(report["AREA NAME"]),
        "status_desc": clean_text(report["Status Desc"]),
        "total_victim_count": pd.NA,
        "any_victim_shot": pd.NA,
        "offense_entry": offenses["code"] + " - " + description.fillna(""),
        "statute": pd.NA,
        "legal_code": pd.NA,
        "offense_classification": pd.NA,
        "nibrs_code": pd.NA,
        "local_offense_code": offenses["code"],
        "offense_description": description,
    })[COLUMNS]


def clean_nibrs(raw):
    """The NIBRS Offenses file: already one row per offense.

    The offense cell is usually a statute entry ending in the NIBRS code, which fills in the few rows whose
    NIBR Code is blank; a few rows instead give an old LAPD crime code (LOCAL_PATTERN).
    """
    entry = clean_text(raw["NIBR Description"])
    statute = entry.str.extract(STATUTE_PATTERN)
    local = entry.where(statute["statute"].isna()).str.extract(LOCAL_PATTERN)
    return pd.DataFrame({
        "la_source": NIBRS_SOURCE,
        "case_no": raw["CaseNo"],
        "offense_id": raw["UniqueNIBRNo"],
        "offense_seq": raw.groupby("CaseNo").cumcount() + 1,
        "date_occ": parse_dates(raw["Date OCC"]),
        "time_occ": parse_times(raw["Time OCC"]),
        "date_rptd": parse_dates(raw["Date Rptd"]),
        "area_name": clean_text(raw["AREA NAME"]),
        "status_desc": clean_text(raw["Status Desc"]),
        "total_victim_count": pd.to_numeric(raw["TotalVictimCount"], errors="coerce").astype("Int64"),
        "any_victim_shot": raw["Victim Shot"].map({"Yes": True, "No": False}).astype("boolean"),
        "offense_entry": entry,
        "statute": statute["statute"],
        "legal_code": statute["legal_code"],
        "offense_classification": statute["offense_class"],
        "nibrs_code": clean_text(raw["NIBR Code"]).fillna(statute["nibrs_code"]),
        "local_offense_code": local["local_code"],
        "offense_description": clean_text(statute["description"].fillna(local["local_description"])),
    })[COLUMNS]


def clean(paths):
    """Return {file name: DataFrame} for cleaned/."""
    old = pd.read_csv(paths.la_old, **READ_AS_TEXT)
    nibrs = pd.read_csv(paths.la_nibrs, **READ_AS_TEXT)
    nibrs = nibrs[~nibrs["CaseNo"].isin(set(old["DR_NO"]))]
    return {OFFENSES_FILE: pd.concat([clean_old(old), clean_nibrs(nibrs)], ignore_index=True)}


def standardize(paths):
    """Return (offenses in the shared layout, {})."""
    cleaned = read_text_csv(paths.cleaned(OFFENSES_FILE))
    out = pd.DataFrame({
        "source_row_id": cleaned["offense_id"],
        "case_id": cleaned["case_no"],
        "occurred_date": cleaned["date_occ"],
        "occurred_time": cleaned["time_occ"],
        "reported_date": cleaned["date_rptd"],
        "nibrs_code": cleaned["nibrs_code"],
        "source_offense_code": cleaned["statute"].fillna(cleaned["local_offense_code"]).fillna(cleaned["nibrs_code"]),
        "source_offense_description": cleaned["offense_description"],
        "source_offense_text": cleaned["offense_entry"],
        "statute": cleaned["statute"],
        "legal_code": cleaned["legal_code"],
        "offense_class": cleaned["offense_classification"],
        "possible_duplicate": False,
        "case_status": cleaned["status_desc"],
        "police_division": cleaned["area_name"],
        "total_victim_count": cleaned["total_victim_count"],
        "any_victim_shot": cleaned["any_victim_shot"],
    })
    return finish(out, "LA"), {}
