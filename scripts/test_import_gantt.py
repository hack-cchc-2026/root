"""python3 -m unittest scripts/test_import_gantt.py (no necesita openpyxl)."""

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from import_gantt import parse_predecessors, role_for, workdays_back  # noqa: E402


class PredecessorsTest(unittest.TestCase):
    def test_formats_of_the_gantt(self):
        self.assertEqual(parse_predecessors("13FC"), [(13, "FC", 0)])
        self.assertEqual(parse_predecessors("5FC-20"), [(5, "FC", -20)])
        self.assertEqual(parse_predecessors("1FC+5"), [(1, "FC", 5)])
        self.assertEqual(parse_predecessors("19FC, 31FC-5"), [(19, "FC", 0), (31, "FC", -5)])
        self.assertEqual(parse_predecessors("95FC, 100FC,102FC"), [(95, "FC", 0), (100, "FC", 0), (102, "FC", 0)])

    def test_empty_and_default_type(self):
        self.assertEqual(parse_predecessors(None), [])
        self.assertEqual(parse_predecessors("  "), [])
        self.assertEqual(parse_predecessors("7"), [(7, "FC", 0)])

    def test_garbage_fails_loudly(self):
        with self.assertRaises(ValueError):
            parse_predecessors("13XX")

    def test_roles(self):
        self.assertEqual(role_for("2.2"), "capataz_tierras")
        self.assertEqual(role_for("3.17"), "capataz_og")
        self.assertEqual(role_for("4.2.1"), "jefe_terminaciones")
        self.assertEqual(role_for("7.1"), "jefe_obra")


class WorkdaysTest(unittest.TestCase):
    def test_skips_good_friday(self):
        self.assertEqual(workdays_back("2027-04-09", 10, ["2027-03-26"]), "2027-03-25")
        self.assertEqual(workdays_back("2027-04-09", 10, []), "2027-03-26")


if __name__ == "__main__":
    unittest.main()
