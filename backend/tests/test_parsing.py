"""Fast unit tests for the parsing rules, using tiny made-up inputs (no data files needed)."""

import pandas as pd

from crime_pipeline.cities import la, sd
from crime_pipeline.common import COLUMNS, clean_text, finish, whole_number


def old_reports(**columns):
    """Rows of LAPD's old Crime Data file; columns not given are blank."""
    names = ["DR_NO", "Date Rptd", "DATE OCC", "TIME OCC", "AREA NAME", "Status Desc", "Crm Cd", "Crm Cd Desc",
             "Crm Cd 1", "Crm Cd 2", "Crm Cd 3", "Crm Cd 4"]
    rows = len(next(iter(columns.values())))
    return pd.DataFrame({name: columns.get(name, [None] * rows) for name in names})


def test_la_old_report_gives_one_offense_per_crime_code():
    raw = old_reports(DR_NO=["201", "202"], **{"DATE OCC": ["2020 Nov 07 12:00:00 AM"] * 2, "TIME OCC": ["0845", "5"],
                      "Crm Cd": ["330", "624"], "Crm Cd Desc": ["BURGLARY FROM VEHICLE", "BATTERY - SIMPLE ASSAULT"],
                      "Crm Cd 1": ["330", None], "Crm Cd 2": ["740", None], "Crm Cd 3": ["330", None]})
    out = la.clean_old(raw)
    assert out["offense_id"].tolist() == ["201_1", "201_2", "202_1"], "repeated codes count once; a blank Crm Cd 1 uses Crm Cd"
    assert out["local_offense_code"].tolist() == ["330", "740", "624"]
    assert out["offense_description"].tolist()[0] == "BURGLARY FROM VEHICLE"
    assert out["offense_description"].tolist()[1].startswith("VANDALISM - FELONY"), "other codes are named from the lookup"
    assert out["date_occ"].tolist() == ["2020-11-07"] * 3
    assert out["time_occ"].tolist() == ["08:45", "08:45", "00:05"]
    assert out["nibrs_code"].isna().all() and out["la_source"].eq(la.OLD_SOURCE).all()


def test_la_nibrs_rows_fill_a_blank_code_and_read_old_lapd_codes():
    raw = pd.DataFrame({
        "CaseNo": ["1", "1", "2"], "UniqueNIBRNo": ["1_220_0", "1_290_1", "2__0"],
        "Date OCC": ["2025 Jan 04 08:05:00 AM"] * 3, "Date Rptd": ["2025 Jan 04 12:25:34 PM"] * 3,
        "Time OCC": ["0805"] * 3, "AREA NAME": ["Wilshire            "] * 3, "Status Desc": ["Open"] * 3,
        "TotalVictimCount": ["2", "2", "1"], "Victim Shot": ["No", "Yes", "No"],
        "NIBR Code": ["220", None, None],
        "NIBR Description": ["459 - PC - F - Burglary - Non-Residential - 220",
                             "594(B)(1) - PC - F - Vandalism ($400 Or More) - Felony - 290", "110  - CRIMINAL HOMICIDE"],
    })
    out = la.clean_nibrs(raw)
    assert out["nibrs_code"].tolist()[:2] == ["220", "290"], "a blank NIBR Code comes from the description"
    assert pd.isna(out.loc[2, "nibrs_code"]) and out.loc[2, "local_offense_code"] == "110"
    assert out["offense_description"].tolist() == ["Burglary - Non-Residential", "Vandalism ($400 Or More) - Felony",
                                                   "CRIMINAL HOMICIDE"]
    assert out["area_name"].eq("Wilshire").all() and out["any_victim_shot"].tolist() == [False, True, False]


def test_la_statute_entry_fields():
    fields = pd.Series(["243(A) - PC - M - Battery On Person - Simple - 13B"]).str.extract(la.STATUTE_PATTERN).iloc[0]
    assert fields.to_dict() == {"statute": "243(A)", "legal_code": "PC", "offense_class": "M",
                                "description": "Battery On Person - Simple", "nibrs_code": "13B"}


def test_la_local_code_entry_fields():
    fields = pd.Series(["210B - ROBBERY - BUSINESS"]).str.extract(la.LOCAL_PATTERN).iloc[0]
    assert fields.to_dict() == {"local_code": "210B", "local_description": "ROBBERY - BUSINESS"}


def test_la_truncated_entry_does_not_parse():
    fields = pd.Series(["14601.2(A) - VC - M - Driv - Susp/Etc Lic - Dui - Vio -"]).str.extract(la.STATUTE_PATTERN)
    assert fields.isna().all(axis=None)


def test_la_dates_parse_both_export_formats():
    dates = la.parse_dates(pd.Series(["10/01/2006 12:00:00 AM", "2020 Feb 17 11:30:00 PM", "", None]))
    assert dates.tolist()[:2] == ["2006-10-01", "2020-02-17"] and dates.isna().tolist() == [False, False, True, True]


def test_sd_statute_with_class():
    fields = pd.Series(["487 (A) PC GRAND THEFT (Shoplifting) (F)"]).str.extract(sd.STATUTE_PATTERN).iloc[0]
    assert fields.to_dict() == {"statute": "487 (A)", "legal_code": "PC",
                                "description": "GRAND THEFT (Shoplifting)", "offense_class": "F"}


def test_sd_warrant_statute_without_class():
    fields = pd.Series(["BW-F ZZ FELONY BENCH WARRANT (OUR AGENCY)"]).str.extract(sd.STATUTE_PATTERN).iloc[0]
    assert fields["statute"] == "BW-F" and fields["legal_code"] == "ZZ" and pd.isna(fields["offense_class"])


def test_whole_number_drops_float_suffix():
    assert whole_number(pd.Series(["92105.0", "822", None, "abc"])).tolist() == ["92105", "822", pd.NA, pd.NA]


def test_clean_text_collapses_spaces_and_blanks():
    assert clean_text(pd.Series(["  a   b ", "", None])).tolist() == ["a b", pd.NA, pd.NA]


def test_finish_returns_shared_layout():
    out = finish(pd.DataFrame({"case_id": ["1"]}), "SD")
    assert list(out.columns) == COLUMNS
    assert out.loc[0, ["city", "county_fips"]].tolist() == ["San Diego", "06073"]
