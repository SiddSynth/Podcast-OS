"""All test clients use synthetic data in a disposable database."""
import os
import tempfile
from pathlib import Path

_test_dir = tempfile.TemporaryDirectory(prefix="podcastos-test-")
root = Path(_test_dir.name)
os.environ["DATABASE_URL"] = f"sqlite:///{root.joinpath('test.db').as_posix()}"
os.environ["UPLOADS_DIRECTORY"] = str(root / "uploads")
