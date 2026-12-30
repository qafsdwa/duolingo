"""Run from the repo root after build. Requires only Python's standard library."""

import base64
from datetime import datetime, timedelta, timezone
import json
import os
from pathlib import Path
import select
import subprocess
import tempfile
import unittest


def token(sub):
    payload = base64.urlsafe_b64encode(json.dumps({"sub": sub}).encode())
    return "fixture." + payload.decode().rstrip("=") + ".signature"


class OfflineSmoke(unittest.TestCase):
    command = ["node", "--import", "./tests/server/offline-http.mjs", "dist/cli.js"]

    def setUp(self):
        home = tempfile.TemporaryDirectory(dir="node_modules")
        self.addCleanup(home.cleanup)
        self.home = Path(home.name).resolve()
        self.start = (datetime.now(timezone.utc).date() - timedelta(days=1)).isoformat()
        self.env = dict(
            START_DATE=self.start, TZ=os.environ.get("TZ", "UTC"),
            HOME=str(self.home), USERPROFILE=str(self.home), PATH=os.environ["PATH"],
            DUOLINGO_USERNAME="fixture", DUOLINGO_JWT=token("42"), DUOLINGO_REGION="cn",
        )

    def safe(self, text):
        for marker in ["bearer", "authorization", "fixture.", "signature"]:
            self.assertFalse(marker in text.lower(), "credential in output")

    def cli(self, *args, status=0, count=1, **changes):
        env = dict(self.env, EXPECT_REQUESTS=str(count), **changes)
        result = subprocess.run(
            [*self.command, *args], env=env, capture_output=True, text=True, timeout=12
        )
        self.safe(result.stdout + result.stderr)
        self.assertEqual(result.returncode, status, result.stderr)
        if status:
            self.assertEqual(result.stdout, "")
            return result.stderr
        return result.stdout

    def test_vocabulary_options(self):
        help_text = self.cli("known-words", "--help", count=0)
        self.assertIn("server startIndex", help_text)
        self.assertIn("0–10000", help_text)
        self.assertIn("BLOCKED", self.cli("known-words", "en", status=1, count=0))
        for args in [
            ["--sort-by", "MARK_BAD", "--sort-by", "ALPHABETICAL"],
            ["--sort-by=MARK_BAD", "--sort-by=LEARNED_DATE"],
        ]:
            error = self.cli("known-words", "en", *args, status=1, count=0)
            self.assertEqual(error, "[duolingo] Error: Use LEARNED_DATE or ALPHABETICAL.\n")
        error = self.cli("known-words", "en", "--offset", "10001", status=1, count=0)
        self.assertIn("offset from 0 to 10000", error)

    def test_study(self):
        self.assertIn("unknown objective", self.cli("course-path", "--section-index", "7", "-f", "markdown"))
        self.assertIsNone(json.loads(self.cli("xp-summaries", self.start))["summaries"][0]["dailyGoalXp"])
        self.cli("course-path", "--section-index", "1e2", status=1, count=0)
        self.cli("course-path", "--section-index", "9007199254740993", status=1, count=0)
        self.cli("xp-summaries", "2000-01-01", status=1, count=0)

        for args in [("course-path",), ("xp-summaries", self.start)]:
            self.assertIn("oversized", self.cli(*args, status=1, SCENARIO="oversized"))
            self.assertIn("redirect", self.cli(*args, status=1, SCENARIO="redirect"))
            self.assertIn("429", self.cli(*args, status=1, SCENARIO="throttled"))
            self.assertIn("503", self.cli(*args, status=1, count=3, SCENARIO="failure"))

    def test_final_reads(self):
        for args, expected in [
            (["topics", "en", "--limit", "1"], "Sample"),
            (["settings"], '"animationEnabled": false'),
            (["shop", "--limit", "1"], '"currencyType": "ABC"'),
            (["streak-goal"], '"lastCompleteGoal": 0'),
            (["friends"], '"totalXp": 0'),
            (["language", "English"], '"current": true'),
            (["progress", "en", "--offset", "0"], '"next_offset": null'),
        ]:
            with self.subTest(args=args):
                output = self.cli(*args, HTTPS_PROXY="http://proxy.invalid/")
                self.assertIn(expected, output)
                self.assertNotIn("hidden", output)
        for command in ["friends", "shop", "streak-goal", "settings"]:
            self.assertIn("redirect", self.cli(command, status=1, SCENARIO="redirect"))
        for scenario in ["oversized", "gzip"]:
            self.assertIn("oversized", self.cli("user", status=1, SCENARIO=scenario))

    def test_review(self):
        help_text = self.cli("--help", count=0)
        self.assertIn("Global only", help_text)
        self.assertNotIn("course-level-progress", help_text)
        self.assertIn("unknown command", self.cli("course-level-progress", status=1, count=0))
        title = self.cli("languages", "-f", "markdown", SCENARIO="no-title").splitlines()[1].split()[1]
        self.assertEqual(title, "en")
        self.assertIn("course-a", self.cli("language", title, SCENARIO="no-title"))
        self.assertIn("1–20", self.cli("topics", "en", "--limit", "21", status=1, count=0))
        self.assertIn("end of results", self.cli("topics", "en", "-f", "markdown"))
        self.assertEqual(json.loads(self.cli("calendar", "--limit", "1"))["next_offset"], 1)
        self.assertEqual(json.loads(self.cli("calendar", "--offset", "1"))["days"][0]["xp"], 50)
        self.assertEqual(json.loads(self.cli("xp", "--limit", "1"))["total"], 1)

    def test_cli(self):
        self.assertEqual(json.loads(self.cli("currencies")), {"gems": 0, "lingots": 4})
        self.assertEqual(json.loads(self.cli("calendar"))["days"][0]["xp"], 7)
        self.assertIn("Sample", self.cli("current-course-skills"))
        self.assertIn("Sample", self.cli("learned-skills", "en"))
        self.assertIn("current course", self.cli("learned-skills", "fr", status=1))
        user = json.loads(self.cli("user", DUOLINGO_JWT=token(42)))
        self.assertEqual(user["currentCourseId"], "course-a")
        self.assertEqual(user["totalXp"], 120)
        self.assertEqual(json.loads(self.cli("health")), {
            "hearts": 0, "maxHearts": 5, "healthEnabled": False,
        })
        self.assertIn("0 XP", self.cli("-f", "markdown", "progress", "en"))

    def test_global_and_config(self):
        del self.env["DUOLINGO_REGION"]
        self.assertIn("Fixture", self.cli("user", SCENARIO="global"))
        config = self.home / ".config" / "duolingo" / "config"
        config.parent.mkdir(parents=True)
        config.write_text("DUOLINGO_REGION=cn\n")
        config.chmod(0o600)

        def blocked():
            self.assertIn("config", self.cli("user", status=1, count=0))

        blocked()
        config.chmod(0o644)
        blocked()
        config.chmod(0o600)
        full = self.env.copy()
        for region in ("cn", "global"):
            contents = "DUOLINGO_USERNAME=fixture\nDUOLINGO_JWT=" + full["DUOLINGO_JWT"] + "\n"
            config.write_text(contents)
            self.env = {k: v for k, v in full.items() if not k.startswith("DUOLINGO_")}
            blocked()
            config.write_text(contents + "DUOLINGO_REGION=" + region + "\n")
            self.cli("user", SCENARIO=region)
            self.env = dict(full)
            blocked()
            self.env["DUOLINGO_REGION"] = region
            self.cli("user", SCENARIO=region)
            for key in ("DUOLINGO_USERNAME", "DUOLINGO_JWT", "DUOLINGO_REGION"):
                value = self.env.pop(key)
                blocked()
                self.env[key] = value
            self.env["DUOLINGO_REGION"] = "global" if region == "cn" else "cn"
            blocked()

    def test_zero_requests(self):
        def reject(*args, **changes):
            return self.cli(*args, status=1, count=0, **changes)

        for region in ["", "https://redirect.invalid", "CN"]:
            self.assertIn("REGION", reject("user", DUOLINGO_REGION=region))
        for bad in ["malformed", "a.b.c", "a.bm90anNvbg.c"]:
            self.assertIn("subject", reject("user", DUOLINGO_JWT=bad))
        for sub in [None, 0, -1, 0.5, "04", "1/2", True, "9007199254740992"]:
            self.assertIn("subject", reject("user", DUOLINGO_JWT=token(sub)))
        self.assertIn("authenticated user", reject("user", "-u", "other"))
        for args in [("leaderboard",), ("switch-course", "en"), ("voices",), ("audio-url", "sample")]:
            self.assertIn("unsupported", reject(*args))

        for args in [
            ("topics", "en", "--filter", "golden"), ("topics", "en", "--filter", "reviewable"),
            ("friends", "--username", "other"), ("settings", "--url", "x"),
            ("xp", "--limit", "21"), ("calendar", "--offset", "-1"),
            ("shop", "--offset", "1e2"), ("progress", "en", "--limit", "0"),
            ("language", "English", "-u", "other"), ("topics", "en", "-u", "other"),
        ]:
            reject(*args)

    def test_field_errors(self):
        for args, scenario, expected in [
            (["progress", "en"], "no-xp", "course XP"),
            (["progress", "fr"], "", "No matching"),
            (["languages"], "no-language", "course language"),
            (["xp"], "milliseconds", "xpGains"),
            (["streak"], "missing", "streak"),
            (["courses"], "missing", "courses"),
            (["health"], "bad-hearts", "health"),
        ]:
            with self.subTest(args=args):
                self.assertIn(expected, self.cli(*args, SCENARIO=scenario, status=1))

    def test_failures(self):
        for scenario, message in [
            ("throttled", "429"), ("global-throttled", "Do not retry"),
            ("global-long-wait", "503"),
            ("no-id", "identity"), ("no-name", "identity"), ("html", "response body"),
            ("wrong-id", "identity"), ("wrong-name", "identity"), ("missing", "health"),
            ("redirect", "redirect"), ("global-redirect", "redirect"),
            ("unauthorized", "Authentication"), ("failure", "503"), ("timeout", "timeout"),
        ]:
            with self.subTest(scenario=scenario):
                legacy = scenario.startswith("global-")
                response = self.cli(
                    "user" if legacy else "health", SCENARIO=scenario, status=1,
                    count=3 if scenario in {"failure", "timeout"} else 1,
                    DUOLINGO_REGION="global" if legacy else "cn",
                )
                self.assertIn(message, response)

    def test_global_stdio(self):
        del self.env["DUOLINGO_REGION"]
        self.run_stdio(False)

    def test_cn_stdio(self):
        self.run_stdio(True)

    def run_stdio(self, cn):
        with subprocess.Popen(
            [*self.command, "mcp"], env=dict(self.env, EXPECT_REQUESTS="21" if cn else "0"),
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
            text=True,
        ) as server:
            def send(method, params, number=None):
                request = dict(jsonrpc="2.0", method=method, params=params)
                if number is not None:
                    request["id"] = number
                server.stdin.write(json.dumps(request) + "\n")
                server.stdin.flush()
                if number is not None:
                    self.assertTrue(select.select([server.stdout], [], [], 8)[0])
                    line = server.stdout.readline()
                    self.safe(line)
                    reply = json.loads(line)
                    self.assertEqual(reply["id"], number)
                    return reply["result"]

            def call(name, **params):
                result = send("tools/call", {
                    "name": "duolingo_get_" + name,
                    "arguments": dict(response_format="json", **params),
                }, 3)
                self.assertEqual(result.get("isError", False), "username" in params)
                text = result["content"][0]["text"]
                return text if text.startswith("Error:") else json.loads(text)

            try:
                send("initialize", dict(
                    protocolVersion="2025-06-18", capabilities={},
                    clientInfo=dict(name="offline", version="1"),
                ), 1)
                send("notifications/initialized", {})
                tools = send("tools/list", {}, 2)["tools"]
                if not cn:
                    self.assertEqual(len(tools), 21)
                    self.assertEqual([t["name"] for t in tools if not t["annotations"]["readOnlyHint"]],
                                     ["duolingo_switch_course"])
                    return
                self.assertEqual(len(tools), 20)
                words = next(t for t in tools if t["name"] == "duolingo_get_known_words")
                self.assertIn("BLOCKED", words["description"])
                fields = words["inputSchema"]["properties"]
                self.assertEqual(fields["offset"]["maximum"], 10000)
                self.assertIn("server startIndex", fields["offset"]["description"])
                self.assertIn("Server page size", fields["limit"]["description"])
                self.assertIn("No stable snapshot", words["description"])
                self.assertNotIn("duolingo_get_course_level_progress", [t["name"] for t in tools])
                self.assertEqual(call("language_details", language_name="English")["courses"][0]["xp"], 0)
                self.assertEqual(call("topics", language_abbr="en")["skills"][0][0]["name"], "Sample")
                self.assertFalse(call("settings")["animationEnabled"])
                first = call("shop_items", limit=1)
                self.assertEqual(first["items"][0]["currencyType"], "ABC")
                self.assertEqual(first["next_offset"], 1)
                last = call("shop_items", offset=first["next_offset"], limit=1)
                self.assertEqual(last["items"][0]["id"], "second")
                self.assertIsNone(last["items"][0]["name"])
                self.assertIsNone(last["next_offset"])
                self.assertEqual(call("streak_goal")["lastCompleteGoal"], 0)
                following = call("friends")
                self.assertEqual(following["users"], [{"username": "sample", "displayName": "Sample", "totalXp": 0}])
                self.assertNotIn("hidden", str(following))
                for name, args in [
                    ("friends", {"viewerId": 99}), ("settings", {"url": "x"}),
                    ("topics", {"language_abbr": "en", "filter": "reviewable"}),
                    ("shop_items", {"limit": 21}),
                ]:
                    self.assertTrue(send("tools/call", {"name": "duolingo_get_" + name, "arguments": args}, 4)["isError"])
                self.assertEqual(call("course_path")["sections"][0]["index"], 7)
                self.assertIsNone(call("course_path", section_index=7)["units"][0]["teachingObjective"])
                row = call("xp_summaries", start_date=self.start)["summaries"][0]
                self.assertNotIn("userId", row)
                self.assertEqual(row["gainedXp"], 0)
                self.assertTrue(all(t["annotations"]["readOnlyHint"] for t in tools))
                self.assertEqual(call("currencies"), {"gems": 0, "lingots": 4})
                self.assertEqual([d["xp"] for d in call("calendar")["days"]], [7, 50])
                self.assertEqual(call("current_course_skills")["skills"][0][0]["name"], "Sample")
                self.assertEqual(call("learned_skills", language_abbr="en")["fromLanguage"], "zh")
                self.assertEqual(call("user_info")["totalXp"], 120)
                self.assertEqual(len(call("courses")["courses"]), 2)
                self.assertEqual(len(call("languages")), 1)
                self.assertEqual(call("language_progress", language_abbr="en")[0]["xp"], 0)
                self.assertEqual(call("health")["hearts"], 0)
                self.assertEqual(call("streak_info")["site_streak"], 0)
                self.assertEqual(call("daily_xp_progress")["observed_xp_today"], 7)
                self.assertIn("authenticated user", call("health", username="other"))
            finally:
                server.stdin.close()
                try:
                    server.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    server.kill()
                    raise
                stderr = server.stderr.read()
                self.safe(stderr)
                self.assertEqual(stderr, "")
                self.assertEqual(server.returncode, 0)


if __name__ == "__main__":
    unittest.main(verbosity=2)
