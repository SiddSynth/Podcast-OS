"""Stage a clean local install or build a buyer archive from the same allowlist."""

import argparse
from hashlib import file_digest, sha256
from pathlib import Path
import re
import shutil
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo


ROOT = Path(__file__).resolve().parents[1]
ENTRY_FILES = (
    "README.md", "SKILL.md", "docker-compose.yml", "docs/buyer-release.md", "docs/qa-matrix.md",
    "docs/control-inventory.md", "docs/examples/maya-first-clip.srt",
    "backend/__init__.py", "backend/Dockerfile", "backend/.dockerignore",
    "backend/.env.example", "backend/requirements.txt",
    "frontend/Dockerfile", "frontend/.dockerignore", "frontend/.env.example",
    "frontend/package.json", "frontend/package-lock.json",
    "frontend/next.config.ts", "frontend/tsconfig.json", "frontend/postcss.config.mjs",
    "frontend/eslint.config.mjs", "frontend/lib/vercelBackend/sample.generated.json",
    "backend/app/agents/maya.srt", "backend/app/agents/rohan.srt",
)
REVIEW_FILES = (
    "MIT-LICENSE.proposed.txt",
    "THIRD-PARTY-NOTICES.review.md",
    "DEPENDENCY-LICENSES.tsv",
    "UPSTREAM-LICENSE-REFERENCES.zip",
)
DISTRIBUTION_FILES = ("LICENSE", "NOTICE", "third-party-licenses/lucide-react.txt")
CODE_DIRS = {
    "backend/app": {".py"},
    "frontend/app": {".css", ".ts", ".tsx"},
    "frontend/components": {".ts", ".tsx"},
    "frontend/lib": {".ts", ".tsx"},
}


def source_files(root):
    files = {root / name for name in ENTRY_FILES}
    for directory, suffixes in CODE_DIRS.items():
        files.update(path for path in (root / directory).rglob("*") if path.is_file()
                     and path.suffix in suffixes
                     and not any(part.startswith((".", "__")) and part != "__init__.py"
                                 for part in path.relative_to(root).parts))
    for optional in DISTRIBUTION_FILES:
        path = root / optional
        if path.is_file():
            files.add(path)
    for path in sorted(files):
        relative = path.relative_to(root)
        if not path.is_file():
            raise ValueError(f"Missing required buyer file: {relative}")
        if path.resolve() != root.resolve() / relative:
            raise ValueError(f"Buyer files must remain inside the checked-out source: {relative}")
    return sorted(files)


def stage_source(root, destination):
    files = source_files(root)
    destination.mkdir(parents=True, exist_ok=False)
    for original in files:
        target = destination / original.relative_to(root)
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(original, target)
    return len(files)


def _archive_info(name):
    info = ZipInfo(name)
    info.compress_type = ZIP_DEFLATED
    info.external_attr = 0o100644 << 16
    return info


def build_archive(root, output, version, *, distribution_approved=False, review_materials=None):
    review = review_materials is not None
    if not review:
        if not distribution_approved or not (root / "LICENSE").is_file():
            raise ValueError("An owner-approved LICENSE and distribution confirmation are required.")
        missing = [name for name in DISTRIBUTION_FILES if not (root / name).is_file()]
        if missing:
            raise ValueError("Missing owner-approved distribution notices: " + ", ".join(missing))
    if not re.fullmatch(r"[0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.-]+)?", version):
        raise ValueError("Enter a version such as 2.2.0.")
    entries = [(path.relative_to(root).as_posix(), path) for path in source_files(root)]
    if review:
        for name in REVIEW_FILES:
            path = review_materials / name
            if not path.is_file():
                raise ValueError(f"Missing review material: {name}")
            entries.append((f"review/{name}", path))
    label = f"PodcastOS-{version}" + ("-review" if review else "")
    prefix = label + "/"
    output.mkdir(parents=True, exist_ok=True)
    result = output / (label + ".zip")
    manifest = {}
    # Exclusive creation leaves any existing release untouched.
    with result.open("xb") as destination:
        try:
            with ZipFile(destination, "w") as archive:
                for relative, path in entries:
                    payload = path.read_bytes()
                    manifest[relative] = sha256(payload).hexdigest()
                    archive.writestr(_archive_info(prefix + relative), payload)
                checksums = "".join(f"{digest}  {name}\n" for name, digest in manifest.items())
                archive.writestr(_archive_info(prefix + "MANIFEST.sha256"), checksums)
            destination.flush()
            with ZipFile(result) as archive:
                expected = [prefix + name for name in manifest] + [prefix + "MANIFEST.sha256"]
                if archive.namelist() != expected:
                    raise ValueError("Archive contains unexpected files.")
                for name, digest in manifest.items():
                    if sha256(archive.read(prefix + name)).hexdigest() != digest:
                        raise ValueError(f"Archive verification failed for {name}.")
        except BaseException:
            destination.close()
            result.unlink(missing_ok=True)
            raise
    with result.open("rb") as archive:
        return result, file_digest(archive, "sha256").hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    operation = parser.add_mutually_exclusive_group(required=True)
    operation.add_argument("--inventory", action="store_true")
    operation.add_argument("--stage", type=Path, help="Create a clean local source tree for installation tests.")
    operation.add_argument("--output", type=Path, help="Directory for the verified buyer archive.")
    parser.add_argument("--version")
    parser.add_argument("--review-materials", type=Path, help="Include the exact approval documents in a local review ZIP.")
    parser.add_argument("--distribution-approved", action="store_true")
    args = parser.parse_args()
    try:
        if args.inventory:
            for path in source_files(ROOT):
                print(path.relative_to(ROOT).as_posix())
        elif args.stage:
            count = stage_source(ROOT, args.stage)
            print(f"Staged {count} buyer source files for local verification.")
        else:
            if not args.version:
                parser.error("--output requires --version")
            if args.review_materials and args.distribution_approved:
                parser.error("--review-materials and --distribution-approved are mutually exclusive")
            path, digest = build_archive(
                ROOT, args.output, args.version, distribution_approved=args.distribution_approved,
                review_materials=args.review_materials,
            )
            print(path)
            print(f"SHA-256 {digest}")
    except (ValueError, OSError) as error:
        parser.exit(1, f"{error}\n")


if __name__ == "__main__":
    main()
