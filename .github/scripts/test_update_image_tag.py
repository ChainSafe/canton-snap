"""Regression coverage for the devnet deploy image bump (requires mikefarah/yq v4).

Adapted from canton-middleware's .github/scripts/test_update_image_tag.py (#394).
"""

import json
import os
import subprocess
import tempfile
import unittest
from pathlib import Path

from update_image_tag import update_image


DEPLOYMENT = "canton-dapp-ui"
REPOSITORY = "ghcr.io/chainsafe/canton-dapp"
SOURCE = Path(__file__).resolve().parents[2]
WORKFLOW = SOURCE / ".github/workflows/dapp-docker.yml"


def fixture(quote="", newline="\n"):
    # The shape of the dev values file, including the comment and blank line
    # before a top-level key that `yq -i` drops.
    return (f'''deployments:
  {DEPLOYMENT}:
    spec:
      template:
        spec:
          containers:
            - name: {DEPLOYMENT}
              image: {quote}{REPOSITORY}:1.6.1{quote} # keep comment
              imagePullPolicy: IfNotPresent
              env:
                - name: VITE_NETWORK
                  value: "devnet"

# Per-workload ServiceAccounts.
serviceAccounts:
  {DEPLOYMENT}:
    enabled: true
''').replace("\n", newline).encode()


class UpdateImageTagTests(unittest.TestCase):
    def test_yq_in_place_edit_drops_the_blank_line(self):
        # The failure this replaces: yq changes more than the image line.
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "values.yaml"
            path.write_bytes(fixture())
            subprocess.run(
                ["yq", "eval", "-i",
                 f'.deployments["{DEPLOYMENT}"].spec.template.spec.containers[0].image = "{REPOSITORY}:main-13b07ac"',
                 str(path)],
                check=True,
            )
            self.assertNotEqual(len(path.read_bytes().splitlines()), len(fixture().splitlines()))

    def test_preserves_every_other_byte(self):
        for quote in ("", '"', "'"):
            for newline in ("\n", "\r\n"):
                with self.subTest(quote=quote, newline=newline):
                    original = fixture(quote, newline)
                    expected = original.replace(
                        f"{REPOSITORY}:1.6.1".encode(), f"{REPOSITORY}:main-13b07ac".encode(),
                    )
                    self.assertEqual(update_image(original, DEPLOYMENT, REPOSITORY, "main-13b07ac"), expected)
                    self.assertEqual(len(original.splitlines()), len(expected.splitlines()))

    def test_image_as_first_container_key(self):
        original = fixture().replace(
            f"            - name: {DEPLOYMENT}\n              image:".encode(),
            b"            - image:",
        )
        expected = original.replace(b":1.6.1", b":main-13b07ac")
        self.assertEqual(update_image(original, DEPLOYMENT, REPOSITORY, "main-13b07ac"), expected)

    def test_yq_error_is_visible_and_file_unchanged(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "values.yaml"
            original = b"deployments: [invalid yaml\n"
            path.write_bytes(original)
            result = subprocess.run(
                ["python3", str(Path(__file__).with_name("update_image_tag.py")),
                 str(path), DEPLOYMENT, REPOSITORY, "main-13b07ac"],
                capture_output=True,
            )
            self.assertNotEqual(result.returncode, 0)
            diagnostic = subprocess.run(["yq", "eval", ".", "-"], input=original, capture_output=True)
            self.assertNotEqual(diagnostic.returncode, 0)
            self.assertTrue(diagnostic.stderr)
            self.assertIn(diagnostic.stderr, result.stderr)
            self.assertEqual(path.read_bytes(), original)

    def test_already_current_is_noop(self):
        original = fixture()
        self.assertEqual(update_image(original, DEPLOYMENT, REPOSITORY, "1.6.1"), original)

    def test_wrong_repository_rejected(self):
        with self.assertRaises(ValueError):
            update_image(fixture(), DEPLOYMENT, "ghcr.io/other/dapp", "main-abc1234")

    def test_missing_deployment_rejected(self):
        with self.assertRaises(subprocess.CalledProcessError):
            update_image(fixture(), "missing", REPOSITORY, "main-abc1234")

    def test_missing_or_ambiguous_image_line_rejected(self):
        original = fixture()
        ambiguous = original + f"other:\n  image: {REPOSITORY}:1.6.1\n".encode()
        folded = original.replace(
            f"image: {REPOSITORY}:1.6.1 # keep comment".encode(),
            f"image: >-\n                {REPOSITORY}:1.6.1".encode(),
        )
        for contents in (ambiguous, folded):
            with self.subTest(contents=contents), self.assertRaises(ValueError):
                update_image(contents, DEPLOYMENT, REPOSITORY, "main-abc1234")

    def test_invalid_tags_rejected(self):
        for tag in ("", "-bad", "a/b", "tag\nother", "a" * 129):
            with self.subTest(tag=tag), self.assertRaises(ValueError):
                update_image(fixture(), DEPLOYMENT, REPOSITORY, tag)

    def test_untagged_and_digest_images_rejected(self):
        original = fixture()
        for image in (REPOSITORY, REPOSITORY + "@sha256:" + "a" * 64):
            with self.subTest(image=image), self.assertRaises(ValueError):
                update_image(original.replace(f"{REPOSITORY}:1.6.1".encode(), image.encode()),
                             DEPLOYMENT, REPOSITORY, "main-abc1234")

    def test_cli_failure_does_not_write_file(self):
        original = fixture()
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "values.yaml"
            path.write_bytes(original)
            result = subprocess.run(
                ["python3", str(Path(__file__).with_name("update_image_tag.py")),
                 str(path), DEPLOYMENT, REPOSITORY, "invalid/tag"],
                capture_output=True,
            )
            self.assertNotEqual(result.returncode, 0)
            self.assertEqual(path.read_bytes(), original)


class WorkflowStepTests(unittest.TestCase):
    """Run the workflow's own update step against an isolated infra git repo."""

    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        (self.root / ".src").symlink_to(SOURCE, target_is_directory=True)
        job = json.loads(subprocess.check_output([
            "yq", "eval", "-o=json", ".jobs.open-devnet-pr", str(WORKFLOW),
        ]))
        self.update_step = next(step for step in job["steps"] if step.get("id") == "image")
        self.pr_step = next(step for step in job["steps"] if step["name"] == "Create signed commit and open PR")
        # DIR, FILE and IMAGE_REPO come from the job, so the test follows the workflow.
        self.env = dict(os.environ, **job["env"], VERSION="main-13b07ac",
                        GITHUB_OUTPUT=str(self.root / "outputs"))
        self.path = self.root / self.env["DIR"] / self.env["FILE"]
        self.git("init", "-q")
        self.git("config", "user.name", "Updater tests")
        self.git("config", "user.email", "updater-tests@example.com")
        self.git("config", "commit.gpgsign", "false")

    def git(self, *args):
        return subprocess.run(["git", *args], cwd=self.root, capture_output=True, check=True)

    def prepare(self, contents=None):
        self.path.parent.mkdir(parents=True)
        self.path.write_bytes(contents if contents is not None else fixture())
        self.git("add", "clusters")
        self.git("commit", "-qm", "baseline")

    def run_update(self):
        output = Path(self.env["GITHUB_OUTPUT"])
        output.write_text("")
        result = subprocess.run(["bash", "-e", "-c", self.update_step["run"]],
                                cwd=self.root, env=self.env, capture_output=True, text=True)
        return result, output.read_text()

    def test_job_env_matches_fixture(self):
        self.assertEqual(self.env["IMAGE_REPO"], REPOSITORY)

    def test_deploy_then_rerun_after_merge(self):
        self.prepare()
        result, output = self.run_update()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(output, "changed=true\n")
        self.assertEqual(self.git("diff", "--numstat").stdout.split()[:2], [b"1", b"1"])
        # Main now has the merged deploy PR: a re-run opens no new PR.
        self.git("add", "clusters")
        self.git("commit", "-qm", "deploy merged")
        result, output = self.run_update()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(output, "changed=false\n")
        self.assertIn("devnet already at main-13b07ac", result.stdout)
        self.assertEqual(self.git("diff").stdout, b"")
        self.assertEqual(self.pr_step["if"], "steps.image.outputs.changed == 'true'")

    def test_rerun_with_open_pr_still_reports_changes(self):
        self.prepare()
        for _ in range(2):
            result, output = self.run_update()
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertEqual(output, "changed=true\n")

    def test_unrelated_diff_still_fails_closed(self):
        self.prepare()
        self.path.write_bytes(self.path.read_bytes().replace(b"enabled: true", b"enabled: false"))
        result, output = self.run_update()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("expected exactly one line changed", result.stdout)
        self.assertEqual(output, "")


if __name__ == "__main__":
    unittest.main()
