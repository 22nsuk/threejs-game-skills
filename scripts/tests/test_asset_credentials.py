"""Credential probing reports the active environment without loading profiles."""

import os
from pathlib import Path
import subprocess
import tempfile
import unittest


PROBE = Path(__file__).resolve().parents[2] / "skills/threejs-game-director/scripts/probe_asset_credentials.sh"
KEYS = ("TRIPO_API_KEY", "GEMINI_API_KEY", "ELEVENLABS_API_KEY")


class CredentialProbeTests(unittest.TestCase):
    def test_active_environment_only(self):
        with tempfile.TemporaryDirectory(prefix="asset-probe-") as directory:
            home = Path(directory)
            marker = home / "profile-ran"
            for name in (".bash_profile", ".bashrc", ".zprofile", ".zshrc", ".profile"):
                (home / name).write_text('printf ran > "$HOME/profile-ran"\nexport TRIPO_API_KEY=profile-secret\n')
            cases = ({}, dict.fromkeys(KEYS, "fake-private-value"), {
                KEYS[0]: "", KEYS[1]: "a fake value with spaces", KEYS[2]: "fake-other-value",
            })
            for shell in ("sh", "bash"):
                for keys in cases:
                    with self.subTest(shell=shell, states=[bool(keys.get(key)) for key in KEYS]):
                        env = {"PATH": os.defpath, "HOME": directory, **keys}
                        result = subprocess.run([shell, str(PROBE)], env=env, cwd=home,
                                                capture_output=True, text=True, check=True)
                        expected = "".join(f"{key}={'SET' if keys.get(key) else 'MISSING'}\n" for key in KEYS)
                        self.assertEqual(expected, result.stdout)
                        self.assertEqual("", result.stderr)
                        self.assertFalse(marker.exists())


if __name__ == "__main__":
    unittest.main()
