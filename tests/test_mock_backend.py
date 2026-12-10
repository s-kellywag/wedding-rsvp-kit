"""Unit tests for the mock backend's server-side rules (the same rules
apps-script/Code.gs enforces). Run: python3 -m unittest discover -s tests"""
import importlib.util
import pathlib
import unittest

ROOT = pathlib.Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location("mock", ROOT / "scripts" / "rsvp-mock-backend.py")
mock = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mock)


def households():
    return mock.load_households(ROOT / "demo" / "guests.csv")


class ClampTests(unittest.TestCase):
    def test_csv_has_twelve_synthetic_households(self):
        hh = households()
        self.assertEqual(len(hh), 12)
        for token, h in hh.items():
            self.assertTrue(h["name"].startswith("Guest "), token)

    def test_children_and_adults_are_clamped(self):
        h = households()["partial"]  # no +1, 2 children, 2 events
        payload = {
            "token": "partial",
            "perEvent": {"beachPicnic": "yes", "ceremonyReception": "yes"},
            "companions": [{"name": "Extra Adult", "type": "adult"}]
            + [{"name": f"Kid {i}", "type": "child", "age": 4} for i in range(5)],
        }
        saved, details, status = mock.apply_submission(h, payload)
        self.assertIn("adults_clamped", details)
        self.assertIn("children_clamped", details)
        self.assertEqual([c["type"] for c in saved["companions"]], ["child", "child"])
        self.assertEqual(status, "Submitted")

    def test_uninvited_event_is_rejected(self):
        h = households()["partial"]
        saved, details, _ = mock.apply_submission(
            h, {"perEvent": {"rehearsalDinner": "yes", "beachPicnic": "no", "ceremonyReception": "no"}})
        self.assertNotIn("rehearsalDinner", saved["perEvent"])
        self.assertIn("event_not_invited:rehearsalDinner", details)

    def test_uninvited_event_hidden_from_view(self):
        view = mock.household_view(households()["solo"])
        self.assertNotIn("rehearsalDinner", view["entitlements"]["events"])

    def test_all_no_is_declined(self):
        h = households()["solo"]
        _, _, status = mock.apply_submission(
            h, {"perEvent": {k: "no" for k in h["events"]}, "companions": []})
        self.assertEqual(status, "Declined-All")

    def test_formula_injection_is_neutralized(self):
        h = households()["solo"]
        saved, _, _ = mock.apply_submission(h, {"notes": "=HYPERLINK(\"x\")", "perEvent": {}})
        self.assertTrue(saved["notes"].startswith("'="))

    def test_child_age_clamped(self):
        h = households()["demo"]
        saved, _, _ = mock.apply_submission(
            h, {"companions": [{"name": "A", "type": "child", "age": 40}], "perEvent": {}})
        self.assertEqual(saved["companions"][0]["age"], 17)


if __name__ == "__main__":
    unittest.main()
