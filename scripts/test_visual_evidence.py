import hashlib
import io
import json
from contextlib import redirect_stdout
from pathlib import Path
import re
import tempfile
import unittest
from unittest.mock import patch

from PIL import Image, ImageDraw
import media
import visual_evidence


def fixture(root, name, changed=False, status="captured"):
    report = {"run": name, "status": status, "character": "fixture",
              "method": {"clock": "manual"}, "screenshots": []}
    for index in range(2):
        path = root / f"{name}-{index}.png"
        image = Image.new("RGB", (80, 60), "black")
        ImageDraw.Draw(image).rectangle((index * 10 + 5, 5, 30, 30),
                                       fill="red" if changed else "white")
        image.save(path)
        report["screenshots"].append({
            "id": f"clip-test-{index}", "group": "clip-test", "kind": "clip",
            "timeMs": index * 200, "path": str(path),
            "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
        })
    target = root / "data" / f"{name}.json"
    target.parent.mkdir(exist_ok=True)
    target.write_text(json.dumps(report), encoding="utf-8", newline="\n")
    return target


class EvidenceTests(unittest.TestCase):
    def test_validated_pixels_build_motion_and_matched_comparisons(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            before = fixture(root, "before")
            after = fixture(root, "after", changed=True)
            summary, out = visual_evidence.build(after, before)
            self.assertEqual(summary["imageCount"], 2)
            self.assertEqual(summary["motion"][0]["uniqueFrames"], 2)
            self.assertEqual(summary["visualReview"], "pending")
            self.assertTrue(all(x["meanAbsoluteDiff255"] > 0 for x in summary["comparisons"]))
            self.assertTrue((out / "index.html").exists())
            gif = Path(summary["assets"][0]["sampledGif"])
            with Image.open(gif) as image:
                self.assertEqual(image.n_frames, 2)
            for asset in summary["assets"]:
                self.assertTrue(Path(asset["sheet"]).exists())
            baseline = json.loads(before.read_text())
            baseline["method"]["clock"] = "different"
            before.write_text(json.dumps(baseline))
            with self.assertRaises(ValueError):
                visual_evidence.build(fixture(root, "mismatch"), before)
            self.assertFalse((root / "review" / "mismatch").exists())

    def test_preflight_tampered_duplicate_and_blank_images_are_not_evidence(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            empty = root / "empty.json"
            empty.write_text('{"status":"captured","screenshots":[]}')
            with self.assertRaises(ValueError):
                visual_evidence.load_frames(empty)
            path = fixture(root, "test")
            data = json.loads(path.read_text())
            first = Path(data["screenshots"][0]["path"])
            first.write_bytes(b"not a PNG")
            with self.assertRaises(ValueError):
                visual_evidence.load_frames(path)
            Image.new("RGB", (80, 60), "black").save(first)
            data["screenshots"][0]["sha256"] = hashlib.sha256(first.read_bytes()).hexdigest()
            path.write_text(json.dumps(data))
            with self.assertRaises(ValueError):
                visual_evidence.load_frames(path)
            path = fixture(root, "duplicate")
            data = json.loads(path.read_text())
            data["screenshots"][1]["id"] = data["screenshots"][0]["id"]
            path.write_text(json.dumps(data))
            with self.assertRaises(ValueError):
                visual_evidence.load_frames(path)

    def test_review_requires_known_sheets_and_hash_bound_actionable_findings(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            summary, out = visual_evidence.build(fixture(root, "review"))
            response = {
                "visualReview": "reviewed", "reviewedSheets": [x["sheet"] for x in summary["assets"]],
                "findings": [{"id": "V1", "severity": "low", "imageIds": ["clip-test-0"],
                              "observation": "Visible issue", "proposedFix": "Bounded fix",
                              "verification": "Matched recapture"}],
            }
            raw = root / "agy.json"
            raw.write_text(json.dumps({"status": "SUCCESS", "denied_actions": ["read_file"]}))
            with self.assertRaises(ValueError):
                visual_evidence.import_review(raw, out)
            for key, value in [("reviewedSheets", []), ("reviewedSheets", ["unknown.png"])]:
                invalid = {**response, key: value}
                raw.write_text(json.dumps({"status": "SUCCESS", "response": json.dumps(invalid)}))
                with self.assertRaises(ValueError):
                    visual_evidence.import_review(raw, out)
            invalid = {**response, "findings": [{**response["findings"][0], "imageIds": ["invented"]}]}
            raw.write_text(json.dumps({"status": "SUCCESS", "response": json.dumps(invalid)}))
            with self.assertRaises(ValueError):
                visual_evidence.import_review(raw, out)
            raw.write_text(json.dumps({"status": "SUCCESS", "response": json.dumps(response)}))
            result, path = visual_evidence.import_review(raw, out)
            self.assertEqual(result["visualReview"], "reviewed")
            self.assertEqual(result["findings"][0]["status"], "candidate")
            self.assertEqual(len(result["findings"][0]["imageHashes"]["clip-test-0"]), 64)
            self.assertTrue(path.exists())
            self.assertTrue((out / "visual-review.html").exists())
            self.assertIn("visual-review.html", (out / "index.html").read_text())
            with self.assertRaises(FileExistsError):
                visual_evidence.import_review(raw, out)
            partial_summary, partial_out = visual_evidence.build(fixture(root, "partial"))
            partial = {**response, "visualReview": "partial",
                       "reviewedSheets": [partial_summary["assets"][0]["sheet"]]}
            raw.write_text(json.dumps({"status": "SUCCESS", "response": json.dumps(partial)}))
            result, _ = visual_evidence.import_review(raw, partial_out)
            self.assertEqual(result["visualReview"], "partial")
            self.assertIn("Visual review: partial", (partial_out / "index.html").read_text())

    def test_measurements_validate_crops_dimensions_and_review_sheet_integrity(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            target = fixture(root, "metrics")
            report = json.loads(target.read_text())
            for frame in report["screenshots"]:
                frame.update(kind="pose", theme="dark", subjectRegions=[
                    {"sizeCssPx": 24, "x": 0, "y": 0, "width": 80, "height": 60}])
            target.write_text(json.dumps(report))
            summary, out = visual_evidence.build(target)
            self.assertEqual(len(summary["measurements"]["subjects"]), 2)
            self.assertEqual(len(summary["measurements"]["poseSimilarity"]), 1)
            reviewed = [x["sheet"] for x in summary["assets"]]
            raw = root / "review.json"
            raw.write_text(json.dumps({"visualReview": "reviewed", "reviewedSheets": reviewed, "findings": []}))
            Path(reviewed[0]).write_bytes(b"tampered")
            with self.assertRaises(ValueError):
                visual_evidence.import_review(raw, out)
            report["screenshots"][0]["width"] = 999
            target.write_text(json.dumps(report))
            with self.assertRaises(ValueError):
                visual_evidence.load_frames(target)

    def test_generated_html_is_utf8_with_posix_urls_and_legible_captions(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            summary, out = visual_evidence.build(fixture(root, "encoding"))
            index = (out / "index.html").read_bytes().decode("utf-8")
            for attribute in re.findall(r'(?:src|href)="([^"]*)"', index):
                self.assertNotIn("\\", attribute)
            self.assertTrue(visual_evidence.caption_font(18).size >= 14)
            caption_png = root / "caption.png"
            visual_evidence.sheet([{"id": "clip-test-0", "timeMs": 200,
                                    "image": Image.new("RGB", (80, 60), "black")}], caption_png)
            with Image.open(caption_png) as image:
                band = image.convert("L").crop((0, 0, image.width, 32))
                self.assertGreater(max(band.getextrema()), 100)
            response = root / "review.json"
            response.write_text(json.dumps({
                "visualReview": "reviewed", "reviewedSheets": [a["sheet"] for a in summary["assets"]],
                "findings": [{"id": "V1", "severity": "low", "imageIds": ["clip-test-0"],
                              "observation": "Visible · issue", "proposedFix": "Bounded fix",
                              "verification": "Matched recapture"}],
            }), encoding="utf-8", newline="\n")
            review, target = visual_evidence.import_review(response, out)
            self.assertEqual(review["visualReview"], "reviewed")
            page = target.with_suffix(".html").read_bytes().decode("utf-8")
            self.assertIn("·", page)
            self.assertIn("Visible · issue", page)
            for attribute in re.findall(r'(?:src|href)="([^"]*)"', page):
                self.assertNotIn("\\", attribute)

    def test_blocked_and_partial_captures_are_rejected(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for status in ["failed", "blocked", "partial", "BLOCKED"]:
                with self.subTest(status=status):
                    with self.assertRaises(ValueError):
                        visual_evidence.load_frames(fixture(root, f"status-{status.lower()}", status=status))
            path = fixture(root, "capture-status")
            data = json.loads(path.read_text(encoding="utf-8"))
            data.pop("status")
            data["captureStatus"] = "Partial"
            path.write_text(json.dumps(data), encoding="utf-8", newline="\n")
            with self.assertRaises(ValueError):
                visual_evidence.load_frames(path)

    def test_review_completeness_severity_and_merge_guards(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            summary, out = visual_evidence.build(fixture(root, "strict"))
            sheets = [asset["sheet"] for asset in summary["assets"]]
            base = {"visualReview": "reviewed", "reviewedSheets": sheets, "findings": []}
            response = root / "strict.json"
            response.write_text(json.dumps({**base, "notReviewed": ["sheet-00.png"]}),
                                encoding="utf-8", newline="\n")
            with self.assertRaisesRegex(ValueError, "notReviewed"):
                visual_evidence.import_review(response, out)
            finding = {"id": "V1", "severity": "critical", "imageIds": ["clip-test-0"],
                       "observation": "Visible issue", "proposedFix": "Fix", "verification": "Recapture"}
            response.write_text(json.dumps({**base, "findings": [finding]}),
                                encoding="utf-8", newline="\n")
            with self.assertRaisesRegex(ValueError, "severity"):
                visual_evidence.import_review(response, out)
            with self.assertRaises(ValueError):
                visual_evidence.merge_reviews(
                    [{"visualReview": "reviewed", "reviewedSheets": ["a.png"],
                      "findings": [{"id": "V1", "observation": "no ids"}]}], {"a.png"})
            self.assertFalse((out / "visual-review.json").exists())

    def test_reserved_windows_run_ids_and_partial_output_cleanup(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for run in ["CON", "com1", "LPT9.report", "report."]:
                with self.subTest(run=run):
                    with self.assertRaises(ValueError):
                        visual_evidence.validate_run_id(run)
            visual_evidence.validate_run_id("console-report")
            report = fixture(root, "atomic")
            with patch("visual_evidence.sheet", side_effect=RuntimeError("boom")):
                with self.assertRaises(RuntimeError):
                    visual_evidence.build(report)
            self.assertFalse((root / "review" / "atomic").exists())
            summary, out = visual_evidence.build(report)
            self.assertTrue((out / "evidence.json").exists())


class MediaTests(unittest.TestCase):
    def test_sheet_pair_and_argument_validation(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            sources = []
            for index, colour in enumerate(["red", "green", "blue"]):
                path = root / f"{index}.png"
                Image.new("RGB", (40, 30), colour).save(path)
                sources.append(str(path))
            sheet_out = root / "sheet.jpg"
            with redirect_stdout(io.StringIO()):
                media.main(["sheet", str(sheet_out), sources[0], sources[1], "--labels", "A|B"])
            self.assertTrue(sheet_out.exists())
            pair_out = root / "pair.jpg"
            with redirect_stdout(io.StringIO()):
                media.main(["pair", str(pair_out), sources[0], sources[2]])
            self.assertTrue(pair_out.exists())
            for args in [[], ["sheet"], ["pair", str(root / "x.jpg"), sources[0]],
                         ["web", sources[0]], ["strip", "--h", "640"], ["mp4", "--w", "540"],
                         ["sheet", str(root / "y.jpg"), sources[0], sources[1],
                          "--labels", "only-one"]]:
                with self.subTest(args=args), self.assertRaises(SystemExit):
                    media.main(list(args))

    def test_font_falls_back_to_sized_default(self):
        with patch.object(media, "FONT_CANDIDATES", []):
            self.assertGreaterEqual(media.font(18).size, 10)
        with patch.object(visual_evidence, "FONT_CANDIDATES", []):
            self.assertGreaterEqual(visual_evidence.caption_font(18).size, 10)


if __name__ == "__main__":
    unittest.main()
