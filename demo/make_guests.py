#!/usr/bin/env python3
"""Generate demo/guests.csv: 12 invented households for the RSVP demo.

Every name, email and phone here is synthetic:
  - names are "Guest One" ... and households "Household One" ...
  - emails use the reserved domain wedding.example (RFC 2606)
  - phones use the obviously fake +00 0000 00xx pattern

The columns match the "Guests" tab that apps-script/setup.gs reads, plus a
Demo_Token column that only the local mock backend uses (setup.gs ignores it
and mints real random tokens). Together the rows cover every RSVP path: solo,
+1, family-only event, children with ages, the lot, a Portuguese-language
household, a partial invitation and an already-answered household.

Run:  python3 demo/make_guests.py        (writes demo/guests.csv)
"""
import csv
import pathlib

WORDS = ["One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight",
         "Nine", "Ten", "Eleven", "Twelve"]
EVENTS = ["BeachPicnic", "RehearsalDinner", "CeremonyReception", "DayAfterBrunch"]
PUBLIC = {"BeachPicnic", "CeremonyReception", "DayAfterBrunch"}
ALL = set(EVENTS)

# token, language, family?, +1, children, invited events, what it demonstrates
HOUSEHOLDS = [
    ("demo",         "en",    True,  1, 3, ALL,    "the lot: every event, a +1 and up to 3 children"),
    ("family",       "en",    True,  0, 0, ALL,    "close family: all four events, no +1, no children"),
    ("partial",      "en",    False, 0, 2, {"BeachPicnic", "CeremonyReception"}, "partial invitation: two events, 2 children"),
    ("answered",     "en",    False, 1, 1, PUBLIC, "already answered: opens on the review screen"),
    ("long",         "en",    True,  1, 3, ALL,    "longest page: every field filled"),
    ("ptbr",         "pt-BR", False, 1, 2, PUBLIC, "Portuguese household: /rsvp redirects to /pt-br/rsvp"),
    ("solo",         "en",    False, 0, 0, PUBLIC, "solo guest, no +1"),
    ("plusone",      "en",    False, 1, 0, PUBLIC, "a +1, no children"),
    ("kids",         "pt-BR", False, 0, 2, PUBLIC, "children only, in Portuguese"),
    ("rehearsal",    "en",    True,  0, 1, ALL,    "family-only event plus one child"),
    ("solo-pt",      "pt-BR", False, 0, 0, PUBLIC, "solo guest in Portuguese"),
    ("wedding-only", "en",    False, 1, 0, {"CeremonyReception"}, "wedding day only, with a +1"),
]

HEADERS = (["Name", "Household", "Guest Role", "Email", "Phone", "Language",
            "Immediate Family", "Allowed +1", "Allowed Children"]
           + ["Invited_" + e for e in EVENTS] + ["Demo_Token", "Demo_Note"])


def rows():
    for i, (token, lang, family, plus_one, kids, invited, note) in enumerate(HOUSEHOLDS):
        n = i + 1
        yield {
            "Name": f"Guest {WORDS[i]}",
            "Household": f"Household {WORDS[i]}",
            "Guest Role": "Primary",
            "Email": f"guest{n:02d}@wedding.example",
            "Phone": f"+00 0000 00{n:02d}",
            "Language": lang,
            "Immediate Family": "TRUE" if family else "FALSE",
            "Allowed +1": "TRUE" if plus_one else "FALSE",
            "Allowed Children": str(kids),
            **{"Invited_" + e: ("TRUE" if e in invited else "FALSE") for e in EVENTS},
            "Demo_Token": token,
            "Demo_Note": note,
        }


def main():
    out = pathlib.Path(__file__).resolve().parent / "guests.csv"
    with out.open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=HEADERS)
        w.writeheader()
        for r in rows():
            w.writerow(r)
    print(f"wrote {out.name}: {len(HOUSEHOLDS)} households")


if __name__ == "__main__":
    main()
