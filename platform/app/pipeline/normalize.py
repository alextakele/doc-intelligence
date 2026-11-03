"""
Value normalisation.

Two local details drive most false mismatches in Ethiopian document packs:

1. Dates appear in both the Ethiopian and Gregorian calendars, sometimes on
   different documents in the same pack. Every date is converted to a common
   calendar before any comparison.
2. A name is written in Amharic on one document and Latin letters on another,
   and Latin spellings of the same name vary. Names are compared by
   transliteration plus fuzzy scoring, never by exact string equality.

Per the architecture: original values are always preserved alongside the
normalised value, so a reviewer can see what was actually on the page.
"""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass
from datetime import date
from typing import Optional

from rapidfuzz import fuzz

# --------------------------------------------------------------------------
# Ethiopian calendar
# --------------------------------------------------------------------------

# Julian Day Number of 1 Meskerem 1 (Amete Mihret) = 29 August 8 CE (Julian).
_ETHIOPIC_EPOCH_JDN = 1724221

ETHIOPIC_MONTHS = [
    "Meskerem", "Tikimt", "Hidar", "Tahsas", "Tir", "Yekatit",
    "Megabit", "Miyazia", "Ginbot", "Sene", "Hamle", "Nehase", "Pagume",
]


class CalendarError(ValueError):
    """Raised when a date cannot be interpreted in the given calendar."""


def _jdn_to_gregorian(jdn: int) -> date:
    """Convert a Julian Day Number to a proleptic Gregorian date."""
    a = jdn + 32044
    b = (4 * a + 3) // 146097
    c = a - (146097 * b) // 4
    d = (4 * c + 3) // 1461
    e = c - (1461 * d) // 4
    m = (5 * e + 2) // 153
    day = e - (153 * m + 2) // 5 + 1
    month = m + 3 - 12 * (m // 10)
    year = 100 * b + d - 4800 + (m // 10)
    return date(year, month, day)


def _gregorian_to_jdn(d: date) -> int:
    a = (14 - d.month) // 12
    y = d.year + 4800 - a
    m = d.month + 12 * a - 3
    return d.day + (153 * m + 2) // 5 + 365 * y + y // 4 - y // 100 + y // 400 - 32045


def is_ethiopic_leap_year(year: int) -> bool:
    """Pagume has 6 days in the year before a Gregorian leap year."""
    return year % 4 == 3


def ethiopic_month_length(year: int, month: int) -> int:
    if month == 13:
        return 6 if is_ethiopic_leap_year(year) else 5
    return 30


def ethiopic_to_gregorian(year: int, month: int, day: int) -> date:
    """Convert an Ethiopian calendar date to Gregorian."""
    if not 1 <= month <= 13:
        raise CalendarError(f"Ethiopian month must be 1-13, got {month}")
    if year < 1:
        raise CalendarError(f"Ethiopian year must be positive, got {year}")
    max_day = ethiopic_month_length(year, month)
    if not 1 <= day <= max_day:
        raise CalendarError(
            f"{ETHIOPIC_MONTHS[month - 1]} {year} has {max_day} days, got day {day}"
        )
    jdn = _ETHIOPIC_EPOCH_JDN + 365 * (year - 1) + year // 4 + 30 * (month - 1) + (day - 1)
    return _jdn_to_gregorian(jdn)


def gregorian_to_ethiopic(d: date) -> tuple[int, int, int]:
    """Convert a Gregorian date to (year, month, day) in the Ethiopian calendar."""
    days = _gregorian_to_jdn(d) - _ETHIOPIC_EPOCH_JDN
    if days < 0:
        raise CalendarError("Date precedes the Ethiopian epoch")

    # A 4-year cycle is 1461 days, but the years inside it are not equal:
    # the third (year % 4 == 3) carries the 6th day of Pagume. Dividing the
    # remainder by 365 therefore drifts a day once past that year, so the
    # cycle offsets are used directly.
    cycles, rem = divmod(days, 1461)
    year_starts = (0, 365, 730, 1096)  # 365, 365, 366, 365
    index = max(i for i, start in enumerate(year_starts) if start <= rem)

    year = 4 * cycles + index + 1
    day_of_year = rem - year_starts[index]
    month = day_of_year // 30 + 1
    day = day_of_year % 30 + 1
    return year, month, day


# --------------------------------------------------------------------------
# Date parsing
# --------------------------------------------------------------------------

@dataclass(frozen=True)
class NormalisedDate:
    """A date with its original text preserved for the reviewer."""
    raw: str
    gregorian: Optional[date]
    calendar: str          # "gregorian" | "ethiopic" | "unknown"
    confident: bool

    def __str__(self) -> str:
        return self.gregorian.isoformat() if self.gregorian else self.raw



def _plausible_in_both_calendars(year: int) -> bool:
    """
    True when a bare four-digit year could reasonably be either calendar.

    Ethiopian years currently run about 7-8 behind Gregorian ones, so any
    year that is a sensible document date in one is usually sensible in the
    other. Treated as ambiguous rather than guessed.
    """
    return 1900 <= year <= 2100


_DATE_PATTERNS = [
    (re.compile(r"^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$"), ("y", "m", "d")),
    (re.compile(r"^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$"), ("d", "m", "y")),
]


def parse_date(text: str, calendar_hint: str = "auto") -> NormalisedDate:
    """
    Parse a date string into a Gregorian date.

    `calendar_hint` may be "gregorian", "ethiopic" or "auto". Under "auto" a
    13th month proves the Ethiopian calendar; otherwise a year below the
    Gregorian era (< 1900) is treated as Ethiopian, since Ethiopian years run
    roughly 7-8 behind. Ambiguous values are returned with confident=False so
    a rule can ask a human rather than guess.
    """
    raw = (text or "").strip()
    if not raw:
        return NormalisedDate(raw, None, "unknown", False)

    for pattern, order in _DATE_PATTERNS:
        m = pattern.match(raw)
        if not m:
            continue
        parts = dict(zip(order, (int(g) for g in m.groups())))
        y, mo, d = parts["y"], parts["m"], parts["d"]

        calendar = calendar_hint
        confident = True

        if calendar_hint == "auto":
            # A 13th month only exists in the Ethiopian calendar, so it is
            # proof. Otherwise a four-digit year in the modern range is
            # plausible in BOTH calendars and we must not guess: a wrong
            # guess here silently shifts a date by ~8 years and produces a
            # false mismatch downstream. Resolve it by declaring the
            # calendar on the field in the case template; failing that,
            # return the likelier reading flagged for human confirmation.
            if mo == 13:
                calendar, confident = "ethiopic", True
            elif y < 1900:
                calendar, confident = "ethiopic", True
            else:
                calendar = "gregorian"
                confident = not _plausible_in_both_calendars(y)

        try:
            if calendar == "ethiopic":
                return NormalisedDate(raw, ethiopic_to_gregorian(y, mo, d), "ethiopic", confident)
            return NormalisedDate(raw, date(y, mo, d), "gregorian", confident)
        except (ValueError, CalendarError):
            return NormalisedDate(raw, None, calendar, False)

    return NormalisedDate(raw, None, "unknown", False)


# --------------------------------------------------------------------------
# Name matching
# --------------------------------------------------------------------------

# Ge'ez script -> Latin. Deliberately a baseline: enough to bring Amharic and
# Latin spellings into the same space for fuzzy comparison, not a scholarly
# transliteration. Replace only if measurement shows it is the weak link.
_GEEZ_BASE = {
    "ሀ": "h", "ለ": "l", "ሐ": "h", "መ": "m", "ሠ": "s", "ረ": "r", "ሰ": "s",
    "ሸ": "sh", "ቀ": "k", "በ": "b", "ተ": "t", "ቸ": "ch", "ኀ": "h", "ነ": "n",
    "ኘ": "ny", "አ": "a", "ከ": "k", "ኸ": "h", "ወ": "w", "ዐ": "a", "ዘ": "z",
    "ዠ": "zh", "የ": "y", "ደ": "d", "ጀ": "j", "ገ": "g", "ጠ": "t", "ጨ": "ch",
    "ጰ": "p", "ጸ": "ts", "ፀ": "ts", "ፈ": "f", "ፐ": "p", "ቨ": "v",
}
_GEEZ_VOWELS = ["e", "u", "i", "a", "e", "", "o"]


def transliterate(text: str) -> str:
    """Convert Ge'ez syllables to a rough Latin form; pass Latin through."""
    out: list[str] = []
    for ch in text:
        code = ord(ch)
        if 0x1200 <= code <= 0x137F:
            base_index = (code - 0x1200) // 8 * 8 + 0x1200
            vowel_index = (code - 0x1200) % 8
            base = _GEEZ_BASE.get(chr(base_index))
            if base is None:
                continue
            out.append(base + (_GEEZ_VOWELS[vowel_index] if vowel_index < len(_GEEZ_VOWELS) else ""))
        else:
            out.append(ch)
    return "".join(out)


def canonical_name(name: str) -> str:
    """Lowercase, strip accents and punctuation, collapse whitespace."""
    t = transliterate(name or "")
    t = unicodedata.normalize("NFKD", t)
    t = "".join(c for c in t if not unicodedata.combining(c))
    t = re.sub(r"[^\w\s]", " ", t.lower())
    return re.sub(r"\s+", " ", t).strip()


@dataclass(frozen=True)
class NameMatch:
    score: float           # 0-100
    matched: bool
    canonical_a: str
    canonical_b: str
    note: str


# Below this, two names are treated as different people for review purposes.
NAME_MATCH_THRESHOLD = 85.0


def compare_names(a: str, b: str, threshold: float = NAME_MATCH_THRESHOLD) -> NameMatch:
    """
    Compare two personal names across scripts and spellings.

    Token-set scoring so word order and a missing middle name do not read as
    a mismatch: "Abebe Bikila" and "Bikila, Abebe Tesfaye" are the same person.
    """
    ca, cb = canonical_name(a), canonical_name(b)
    if not ca or not cb:
        return NameMatch(0.0, False, ca, cb, "One of the names is empty")

    token_set = fuzz.token_set_ratio(ca, cb)
    token_sort = fuzz.token_sort_ratio(ca, cb)
    score = max(token_set, token_sort)

    if score >= threshold:
        note = "Names match" if score >= 97 else "Names match allowing for spelling variation"
    else:
        note = "Names differ"
    return NameMatch(round(score, 1), score >= threshold, ca, cb, note)
