"""Tests for calendar conversion and name matching.

Covers normal, boundary, low-quality and failure cases. Known date pairs are
real Ethiopian New Year dates, which are the easiest to verify independently.
"""
from datetime import date

import pytest

from app.pipeline.normalize import (
    CalendarError,
    NAME_MATCH_THRESHOLD,
    canonical_name,
    compare_names,
    ethiopic_month_length,
    ethiopic_to_gregorian,
    gregorian_to_ethiopic,
    is_ethiopic_leap_year,
    parse_date,
    transliterate,
)

# --- calendar: normal -----------------------------------------------------

@pytest.mark.parametrize("eth,greg", [
    ((2015, 1, 1), date(2022, 9, 11)),   # Enkutatash 2015
    ((2016, 1, 1), date(2023, 9, 12)),   # leap-adjacent: falls a day later
    ((2017, 1, 1), date(2024, 9, 11)),
    ((2016, 5, 10), date(2024, 1, 19)),
])
def test_ethiopic_to_gregorian_known_dates(eth, greg):
    assert ethiopic_to_gregorian(*eth) == greg


def test_roundtrip_every_month_of_a_year():
    for month in range(1, 14):
        for day in (1, ethiopic_month_length(2016, month)):
            g = ethiopic_to_gregorian(2016, month, day)
            assert gregorian_to_ethiopic(g) == (2016, month, day)


# --- calendar: boundary ---------------------------------------------------

def test_pagume_has_six_days_only_in_a_leap_year():
    assert is_ethiopic_leap_year(2015) and ethiopic_month_length(2015, 13) == 6
    assert not is_ethiopic_leap_year(2016) and ethiopic_month_length(2016, 13) == 5


def test_last_day_of_leap_year_converts():
    assert ethiopic_to_gregorian(2015, 13, 6) == date(2023, 9, 11)


def test_day_after_pagume_is_new_year():
    assert ethiopic_to_gregorian(2015, 13, 6) + __import__("datetime").timedelta(days=1) \
        == ethiopic_to_gregorian(2016, 1, 1)


# --- calendar: failure ----------------------------------------------------

@pytest.mark.parametrize("eth", [
    (2016, 13, 6),   # Pagume 6 in a non-leap year
    (2016, 14, 1),   # no 14th month
    (2016, 0, 1),
    (2016, 1, 31),   # months are 30 days
    (0, 1, 1),       # year before the epoch
])
def test_invalid_ethiopian_dates_raise(eth):
    with pytest.raises(CalendarError):
        ethiopic_to_gregorian(*eth)


# --- date parsing ---------------------------------------------------------

def test_template_hint_resolves_the_calendar():
    assert parse_date("2016-01-01", "ethiopic").gregorian == date(2023, 9, 12)
    assert parse_date("2016-01-01", "gregorian").gregorian == date(2016, 1, 1)


def test_thirteenth_month_proves_ethiopian_without_a_hint():
    d = parse_date("2016-13-05")
    assert d.calendar == "ethiopic" and d.confident


def test_ambiguous_year_is_flagged_not_guessed():
    # The whole point: a wrong guess shifts the date ~8 years silently.
    d = parse_date("2016-01-01")
    assert not d.confident


@pytest.mark.parametrize("junk", ["", "   ", "garbage", "2024-99-99", "not/a/date"])
def test_unparseable_input_is_not_confident(junk):
    d = parse_date(junk)
    assert not d.confident and d.gregorian is None


def test_original_text_is_always_preserved():
    assert parse_date(" 15/03/2024 ").raw == "15/03/2024"


# --- names ----------------------------------------------------------------

def test_identical_names_match():
    assert compare_names("Abebe Bikila", "Abebe Bikila").score == 100


def test_word_order_and_extra_middle_name_still_match():
    r = compare_names("Abebe Bikila", "Bikila, Abebe Tesfaye")
    assert r.matched


def test_spelling_variation_matches():
    assert compare_names("Abebe Bikila", "Abebe Bekila").matched


def test_amharic_matches_latin_transliteration():
    r = compare_names("አበበ ቢቂላ", "Abebe Bikila")
    assert r.matched, f"scored {r.score}, below {NAME_MATCH_THRESHOLD}"


def test_different_people_do_not_match():
    assert not compare_names("Abebe Bikila", "Tirunesh Dibaba").matched


@pytest.mark.parametrize("a,b", [("", "Abebe"), ("Abebe", ""), ("", "")])
def test_empty_names_never_match(a, b):
    assert not compare_names(a, b).matched


def test_canonical_name_strips_punctuation_and_case():
    assert canonical_name("  ABEBE,  Bikila-Tesfaye ") == "abebe bikila tesfaye"


def test_transliteration_leaves_latin_untouched():
    assert transliterate("Abebe Bikila") == "Abebe Bikila"
