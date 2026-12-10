#!/usr/bin/env python3
"""
Local stand-in for the RSVP Google Apps Script Web App (apps-script/Code.gs).

WHY: the /rsvp form only renders when the backend answers with a valid
household. Pointing RSVP_WEBAPP_URL at this mock lets you run, test and
screenshot the whole flow with no Google account and no real guest data.

It speaks the same JSON contract as Code.gs and applies the SAME server-side
rules: only invited events are returned or accepted, adults are clamped to
plusOneAllowed and children to childrenAllowed, free text is sanitized against
spreadsheet formula injection, and a resubmit updates the same household.

NOTHING LEAVES THIS MACHINE. Submissions are recorded to a local JSON sink
(demo/out/rsvps.json by default); "email me my link" requests and photo
uploads are recorded as dry-run entries (demo/out/outbox.json,
demo/out/photos.json). No email, message or network call is ever made.

Households come from demo/guests.csv (see demo/make_guests.py). Their
Demo_Token column is the token for ?t=:
  t=demo      every event, +1 allowed, up to 3 children
  t=family    all 4 events, no +1, no children (the minimal form)
  t=partial   2 events only (beach picnic + wedding), 2 children
  t=answered  already Submitted: prefilled, button reads "Update"
  t=long      the longest page: everything answered and filled
  t=ptbr      RSVP_Language pt-BR: /rsvp?t=ptbr redirects to /pt-br/rsvp
  ... and six more (see the CSV's Demo_Note column)
  t=bad...    invalid_token: the "we couldn't find your invitation" state

Run:  python3 scripts/rsvp-mock-backend.py [port] [--guests CSV] [--out DIR]
"""
import argparse
import csv
import json
import pathlib
import re
import sys
import threading
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

ROOT = pathlib.Path(__file__).resolve().parent.parent
EVENTS = ["beachPicnic", "rehearsalDinner", "ceremonyReception", "dayAfterBrunch"]
VALID_LANGS = {"en", "pt-BR"}

# Prefilled answers for the two "already replied" demo households.
PREFILLED = {
    "answered": {
        "status": "Submitted",
        "perEvent": {"beachPicnic": "yes", "ceremonyReception": "yes", "dayAfterBrunch": "no"},
        "companions": [
            {"name": "Guest Four Partner", "type": "adult", "perEvent": {}},
            {"name": "Child Four", "type": "child", "age": 7, "perEvent": {}},
        ],
        "dietary": "vegetarian",
        "songRequest": "Any song with a horn section",
        "notes": "Can't wait!",
    },
    "long": {
        "status": "Submitted",
        "perEvent": {"beachPicnic": "yes", "rehearsalDinner": "yes",
                     "ceremonyReception": "yes", "dayAfterBrunch": "no"},
        "companions": [
            {"name": "Guest Five Partner", "type": "adult", "perEvent": {}},
            {"name": "Child Five A", "type": "child", "age": 9, "perEvent": {}},
            {"name": "Child Five B", "type": "child", "age": 6, "perEvent": {}},
            {"name": "Child Five C", "type": "child", "age": 2, "perEvent": {}},
        ],
        "dietary": "One vegetarian, one nut allergy",
        "songRequest": "Something the grandparents can dance to",
        "notes": "We'll arrive on the Thursday. Can't wait to see you both!",
    },
}


def truthy(v):
    return str(v).strip().lower() in {"true", "1", "yes", "y", "x", "sim"}


def norm_yes_no(v):
    if v is True:
        return "yes"
    if v is False:
        return "no"
    s = str("" if v is None else v).strip().lower()
    if s in {"yes", "y", "true", "sim", "1"}:
        return "yes"
    if s in {"no", "n", "false", "nao", "não", "0"}:
        return "no"
    return ""


def sanitize(s):
    """Port of Code.gs _sanitizeText_: strip control chars and neutralize a
    leading = + - @ so a spreadsheet never evaluates guest text as a formula."""
    out = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", "", "" if s is None else str(s))
    if re.match(r"^\s*[=+\-@]", out):
        out = "'" + out
    return out


def clamp_int(v, lo, hi):
    try:
        n = int(float(v))
    except (TypeError, ValueError):
        n = 0
    return max(lo, min(hi, n))


def load_households(path):
    households = {}
    with open(path, newline="", encoding="utf-8") as f:
        for i, row in enumerate(csv.DictReader(f)):
            token = (row.get("Demo_Token") or "").strip()
            if not token:
                continue
            events = {}
            for key in EVENTS:
                col = "Invited_" + key[0].upper() + key[1:]
                if truthy(row.get(col, "")):
                    events[key] = True
            lang = row.get("Language", "en").strip()
            households[token] = {
                "id": f"G{i + 1:05d}",
                "name": row["Name"],
                "language": lang if lang in VALID_LANGS else "en",
                "events": events,
                "plusOneAllowed": 1 if truthy(row.get("Allowed +1", "")) else 0,
                "childrenAllowed": clamp_int(row.get("Allowed Children", 0), 0, 10),
                "current": PREFILLED.get(token) or {
                    "status": "Not Sent", "perEvent": {}, "companions": [],
                    "dietary": "", "songRequest": "", "notes": "",
                },
            }
    return households


def household_view(hh):
    """Code.gs _buildHouseholdView_: invited events only, nothing else."""
    cur = hh["current"]
    return {
        "ok": True,
        "household": {"primaryName": sanitize(hh["name"]), "primaryGuestId": hh["id"]},
        "language": hh["language"],
        "entitlements": {
            "events": dict(hh["events"]),
            "plusOneAllowed": hh["plusOneAllowed"],
            "childrenAllowed": hh["childrenAllowed"],
        },
        "current": {
            "status": cur["status"],
            "perEvent": {k: norm_yes_no(cur["perEvent"].get(k, "")) for k in hh["events"]},
            "companions": cur["companions"],
            "dietary": cur["dietary"],
            "songRequest": cur["songRequest"],
            "notes": cur["notes"],
        },
    }


def apply_submission(hh, payload):
    """Port of Code.gs doPost: re-validate and CLAMP. Never trust the client.
    Returns (saved_current, adjustments, status)."""
    details = []
    invited = hh["events"]
    lang = payload.get("language") if payload.get("language") in VALID_LANGS else hh["language"]

    per_event, any_yes = {}, False
    raw_events = payload.get("perEvent") or {}
    for key in EVENTS:
        if key not in invited:
            if raw_events.get(key) is not None:
                details.append("event_not_invited:" + key)
            continue
        v = norm_yes_no(raw_events.get(key, ""))
        per_event[key] = v
        any_yes = any_yes or v == "yes"

    adults, children = [], []
    companions_in = payload.get("companions")
    for c in companions_in if isinstance(companions_in, list) else []:
        if not isinstance(c, dict):
            continue
        kind = "child" if c.get("type") == "child" else "adult"
        entry = {
            "name": sanitize(c.get("name", ""))[:80],
            "type": kind,
            "perEvent": {k: norm_yes_no((c.get("perEvent") or {}).get(k, "")) for k in EVENTS if k in invited},
        }
        if kind == "child":
            age = c.get("age")
            has_age = age not in (None, "") and re.match(r"^-?\d+(\.\d+)?$", str(age))
            entry["age"] = clamp_int(age, 0, 17) if has_age else None
            children.append(entry)
        else:
            adults.append(entry)

    if len(adults) > hh["plusOneAllowed"]:
        details.append("adults_clamped")
        adults = adults[: hh["plusOneAllowed"]]
    if len(children) > hh["childrenAllowed"]:
        details.append("children_clamped")
        children = children[: hh["childrenAllowed"]]
    companions = adults + children

    status = "Declined-All" if (invited and not any_yes and not companions) else "Submitted"
    saved = {
        "status": status,
        "perEvent": per_event,
        "companions": companions,
        "dietary": sanitize(payload.get("dietary", ""))[:500],
        "songRequest": sanitize(payload.get("songRequest", ""))[:300],
        "notes": sanitize(payload.get("notes", ""))[:1000],
    }
    hh["current"] = saved
    hh["language"] = lang
    return saved, details, status


class Sink:
    """Append-only local JSON files. The only place the mock writes."""

    def __init__(self, out_dir):
        self.dir = pathlib.Path(out_dir)
        self.dir.mkdir(parents=True, exist_ok=True)
        self.lock = threading.Lock()

    def append(self, name, record):
        with self.lock:
            path = self.dir / name
            data = json.loads(path.read_text()) if path.exists() else []
            data.append(record)
            path.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n")


def now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def make_handler(households, sink, lock):
    class Handler(BaseHTTPRequestHandler):
        def _send(self, payload):
            body = json.dumps(payload).encode()
            self.send_response(200)  # like Apps Script: always 200, branch on `ok`
            self.send_header("content-type", "application/json; charset=utf-8")
            self.send_header("content-length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def do_GET(self):
            q = parse_qs(urlparse(self.path).query)
            if "photos" in q:
                return self._send({"ok": True, "guests": [], "couple": []})
            token = (q.get("t") or [""])[0]
            if not token:
                return self._send({"ok": False, "error": "missing_token"})
            with lock:
                hh = households.get(token)
                if not hh:
                    return self._send({"ok": False, "error": "invalid_token"})
                if hh["current"]["status"] in ("", "Not Sent", "Sent"):
                    hh["current"]["status"] = "Opened"
                return self._send(household_view(hh))

        def do_POST(self):
            length = int(self.headers.get("content-length") or 0)
            raw = self.rfile.read(length).decode("utf-8", "replace")
            try:
                payload = json.loads(raw)
            except json.JSONDecodeError:
                return self._send({"ok": False, "error": "bad_request"})
            if not isinstance(payload, dict):
                return self._send({"ok": False, "error": "bad_request"})

            action = payload.get("action")
            if action == "requestLink":
                # Dry run: record that a link WOULD be emailed. Nothing is sent.
                sink.append("outbox.json", {"at": now(), "kind": "requestLink",
                                            "to": str(payload.get("email", ""))[:254],
                                            "sent": False, "note": "dry run, mock backend"})
                return self._send({"ok": True})
            if action == "uploadPhoto":
                token = payload.get("token") or ""
                if token not in households:
                    return self._send({"ok": False, "error": "invalid_token" if token else "missing_token"})
                sink.append("photos.json", {"at": now(), "household": households[token]["id"],
                                            "filename": str(payload.get("filename", ""))[:80],
                                            "bytesBase64": len(payload.get("dataBase64") or "")})
                return self._send({"ok": True, "status": "pending"})

            token = payload.get("token")
            if not token:
                return self._send({"ok": False, "error": "missing_token"})
            with lock:
                hh = households.get(token)
                if not hh:
                    return self._send({"ok": False, "error": "invalid_token"})
                saved, details, status = apply_submission(hh, payload)
                saved_at = now()
                sink.append("rsvps.json", {
                    "savedAt": saved_at,
                    "household": hh["id"],
                    "token": token,
                    "received": payload,
                    "saved": saved,
                    "adjustments": details,
                })
            print(f"[mock] RSVP saved for {hh['id']}: {status}"
                  + (f" (clamped: {', '.join(details)})" if details else ""), flush=True)
            return self._send({"ok": True, "status": status, "savedAt": saved_at,
                               "adjustments": details})

        def log_message(self, fmt, *args):
            sys.stderr.write("[mock] " + (fmt % args) + "\n")

    return Handler


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("port", nargs="?", type=int, default=8787)
    ap.add_argument("--guests", default=str(ROOT / "demo" / "guests.csv"))
    ap.add_argument("--out", default=str(ROOT / "demo" / "out"))
    a = ap.parse_args(argv)
    households = load_households(a.guests)
    server = ThreadingHTTPServer(("127.0.0.1", a.port),
                                 make_handler(households, Sink(a.out), threading.Lock()))
    print(f"RSVP mock backend on http://127.0.0.1:{a.port} "
          f"({len(households)} demo households; writes only to {a.out})", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
