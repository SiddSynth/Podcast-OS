from hashlib import sha256
from zipfile import ZipFile

import pytest

from scripts.buyer_package import DISTRIBUTION_FILES, ENTRY_FILES, REVIEW_FILES, build_archive, stage_source


def test_source_inventory_and_approved_archive_are_reproducible(tmp_path):
    source = tmp_path / "source"
    for relative in (*ENTRY_FILES, "backend/app/main.py", "frontend/app/page.tsx"):
        path = source / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text("Synthetic packaging fixture.", encoding="utf-8")
    for relative in ("backend/.env", "uploads/private.txt", "database/podcast_os.db", "frontend/public/old-recording.mp4"):
        path = source / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(b"Excluded synthetic fixture.")

    staged = tmp_path / "staged"
    assert stage_source(source, staged) == len(ENTRY_FILES) + 2
    assert not (staged / "backend/.env").exists()
    assert not (staged / "uploads").exists()
    out = tmp_path / "archive"
    with pytest.raises(ValueError, match="owner-approved LICENSE"):
        build_archive(source, out, "2.2.0", distribution_approved=True)
    assert not out.exists()

    materials = tmp_path / "review"
    materials.mkdir()
    for name in REVIEW_FILES:
        (materials / name).write_text("Review-only fixture", encoding="utf-8")
    review, _ = build_archive(source, out, "2.2.0", review_materials=materials)
    assert review.name == "PodcastOS-2.2.0-review.zip"
    with ZipFile(review) as data:
        assert "PodcastOS-2.2.0-review/LICENSE" not in data.namelist()
        assert all("PodcastOS-2.2.0-review/review/" + name in data.namelist() for name in REVIEW_FILES)

    (source / "LICENSE").write_text("Fixture only. No repository content.", encoding="utf-8")
    with pytest.raises(ValueError, match="distribution confirmation"):
        build_archive(source, out, "2.2.0", distribution_approved=False)
    with pytest.raises(ValueError, match="distribution notices"):
        build_archive(source, out, "2.2.0", distribution_approved=True)
    for relative in DISTRIBUTION_FILES[1:]:
        path = source / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text("Synthetic notice fixture.", encoding="utf-8")
    archive, digest = build_archive(source, out, "2.2.0", distribution_approved=True)
    second, identical = build_archive(source, tmp_path / "second", "2.2.0", distribution_approved=True)
    assert sha256(archive.read_bytes()).hexdigest() == digest == identical
    assert archive.read_bytes() == second.read_bytes()
    with ZipFile(archive) as data:
        assert data.testzip() is None
        names = data.namelist()
        assert all("PodcastOS-2.2.0/" + name in names for name in DISTRIBUTION_FILES)
        assert "PodcastOS-2.2.0/MANIFEST.sha256" in names
        assert not any(name.endswith(("/.env", ".db", ".mp4")) or "/uploads/" in name for name in names)
