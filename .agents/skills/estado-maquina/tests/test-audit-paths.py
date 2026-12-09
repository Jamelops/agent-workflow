"""Regression: an invalid slug or a link must not write outside the snapshot folder."""

import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

SOURCE = Path(__file__).resolve().parents[1]


class AuditPathsTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(
            prefix="agent-workflow-audit-test-",
            dir=os.environ.get("AGENT_WORKFLOW_TEST_TMP_ROOT"),
        )
        self.addCleanup(self.temp.cleanup)
        self.base = Path(self.temp.name).resolve()
        self.root = self.base / "repo"
        (self.root / "docs").mkdir(parents=True)
        scripts = self.root / ".agents" / "skills" / "estado-maquina"
        scripts.mkdir(parents=True)
        for name in ("audit.sh", "scope-classify.sh"):
            shutil.copy2(SOURCE / name, scripts / name)
        self.script = scripts / "audit.sh"
        subprocess.run(["git", "init", "-q", str(self.root)], check=True)
        self.env = os.environ.copy()
        self.env["HOME"] = str(self.base)
        self.env["USERPROFILE"] = str(self.base)
        node = shutil.which("node")
        self.node_dir = str(Path(node).parent) if node else None
        if os.name == "nt":
            bash = os.environ.get("BASH_EXE", r"C:\Program Files\Git\usr\bin\bash.exe")
            if self.node_dir:
                self.env["NODE_DIR"] = self.node_dir
            self.command = [
                bash, "-c",
                'export PATH=/usr/bin:/mingw64/bin${NODE_DIR:+:$(cygpath -u "$NODE_DIR")}; exec /usr/bin/bash "$@"',
                "bash",
            ]
        else:
            self.command = [shutil.which("bash") or "bash"]
            self.env["PATH"] = "/usr/bin:/bin" + (":" + self.node_dir if self.node_dir else "")

    def audit(self, *args):
        return subprocess.run(
            [*self.command, str(self.script), *args],
            cwd=self.root, env=self.env, capture_output=True, text=True, timeout=30,
        )

    def test_invalid_slugs_do_not_write_even_with_confirm(self):
        for slug in ("../outside", "../../outside", r"..\outside", "/tmp/outside", r"C:\outside", "a/b", ".", "..", ""):
            for args in ((slug,), (slug, "--confirm")):
                with self.subTest(args=args):
                    self.assertEqual(self.audit(*args).returncode, 2)
                    self.assertFalse((self.root / "docs" / "machine-state").exists())
                    self.assertFalse((self.root / ".local" / "estado-maquina" / "machine-id").exists())
                    self.assertFalse((self.base / "outside.md").exists())

    def test_valid_slug_creates_snapshot_and_local_id(self):
        result = self.audit("home")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertTrue((self.root / "docs" / "machine-state" / "home.md").is_file())
        self.assertEqual(
            (self.root / ".local" / "estado-maquina" / "machine-id").read_text(), "home"
        )

    def test_settings_env_and_skill_overrides_are_captured_without_leaking_secrets(self):
        if not self.node_dir:
            self.skipTest("node not available")
        claude = self.base / ".claude"
        claude.mkdir()
        (claude / "settings.json").write_text(
            '{"env":{"SLASH_COMMAND_TOOL_CHAR_BUDGET":"34000","SECRET_X":"hunter2"},'
            '"skillOverrides":{"example-plugin:some-skill":"off"}}',
            encoding="utf-8",
        )
        result = self.audit("home")
        self.assertEqual(result.returncode, 0, result.stderr)
        text = (self.root / "docs" / "machine-state" / "home.md").read_text(encoding="utf-8")
        self.assertIn("| `SLASH_COMMAND_TOOL_CHAR_BUDGET` | `34000` | user |", text)
        self.assertIn("| `SECRET_X` | set | user |", text)
        self.assertNotIn("hunter2", text)
        self.assertIn("| `example-plugin:some-skill` | off | user |", text)

    def test_directory_link_outside_repo_is_rejected(self):
        outside = self.base / "outside"
        outside.mkdir()
        try:
            os.symlink(outside, self.root / "docs" / "machine-state", target_is_directory=True)
        except OSError as exc:
            self.skipTest(f"symlink not available: {exc}")
        result = self.audit("home", "--confirm")
        self.assertEqual(result.returncode, 2, result.stderr)
        self.assertFalse((outside / "home.md").exists())
        self.assertFalse((self.root / ".local" / "estado-maquina" / "machine-id").exists())

    def test_snapshot_file_link_outside_repo_is_rejected(self):
        (self.root / "docs" / "machine-state").mkdir()
        outside = self.base / "outside.md"
        outside.write_text("untouched", encoding="utf-8")
        try:
            os.symlink(outside, self.root / "docs" / "machine-state" / "home.md")
        except OSError as exc:
            self.skipTest(f"symlink not available: {exc}")
        result = self.audit("home", "--confirm")
        self.assertEqual(result.returncode, 2, result.stderr)
        self.assertEqual(outside.read_text(encoding="utf-8"), "untouched")
        self.assertFalse((self.root / ".local" / "estado-maquina" / "machine-id").exists())


if __name__ == "__main__":
    unittest.main()
