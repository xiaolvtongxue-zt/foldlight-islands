"""Prepare the reviewed 4.2.0 source and Static releases without deleting trees.

Run from any directory after final documentation, tests and ``npm run package``.
Only approved public directories/documents and four Static root files are read.
Existing 4.0.0 and 4.1.0 release assets are never outputs of this script.
"""

from pathlib import Path
import hashlib
import json
import re
import stat
import zipfile


ROOT = Path(__file__).resolve().parents[1]
EXPECTED_VERSION = "4.2.0"
# Explicit directory boundaries, dynamic source/test inventories. New runtime
# and planner tests are collected when this script runs after QA is complete.
ROOT_FILES = (
    ".dockerignore", ".gitignore", ".nvmrc", "Dockerfile", "nginx.conf",
    "README.md", "LICENSE", "CONTRIBUTING.md", "CHANGELOG.md", "index.html",
    "package.json", "package-lock.json", "tsconfig.json", "vite.config.ts",
)
DOCUMENTATION_FILES = (
    "docs/design-system.md", "docs/game-research.md", "docs/guidance-design.md",
    "docs/modelscope-research.md", "docs/scene-spec.json", "docs/v4-design.md",
    "docs/validation-report.md", "docs/verification.json",
)
PUBLIC_TREES = {
    "src": (".ts", ".tsx", ".css"),
    "tests": (".test.ts", ".test.tsx"),
    "scripts": (".mjs", ".py"),
    "deploy": (".json", ".md", ".txt"),
    ".github": (".yml", ".yaml", ".md"),
    "docs/images": (".png", ".jpg", ".jpeg", ".webp", ".svg"),
}
PUBLIC_FOLDERS = tuple(PUBLIC_TREES)
STATIC_FILES = ("index.html", "ms_deploy.json", "README.md", "THIRD_PARTY_NOTICES.txt")
REQUIRED_GUIDANCE_FILES = {
    "src/guidance.ts", "src/guidance.css", "src/guide-runtime.ts",
    "src/guide-session.ts", "src/guide-ui.ts", "src/guide-view.ts",
    "tests/guidance.test.ts", "tests/guide-session.test.ts", "tests/guide-view.test.ts",
    "docs/guidance-design.md",
}


def source_files() -> set[str]:
    files = set(ROOT_FILES) | set(DOCUMENTATION_FILES)
    for folder, suffixes in PUBLIC_TREES.items():
        names = inventory(ROOT / folder)
        rejected = sorted(name for name in names if not name.endswith(suffixes))
        if rejected:
            raise RuntimeError(f"Unreviewed public input types under {folder}: {rejected}")
        files.update(f"{folder}/{name}" for name in names)
    if not REQUIRED_GUIDANCE_FILES.issubset(files):
        missing = sorted(REQUIRED_GUIDANCE_FILES - files)
        raise RuntimeError(f"Required guidance source/tests missing: {missing}")
    return files


def checked_path(path: Path) -> Path:
    """Reject redirects, including Windows junctions, before reading or writing."""
    relative = path.relative_to(ROOT)
    current = ROOT
    for part in relative.parts:
        current = current / part
        try:
            info = current.lstat()
        except FileNotFoundError:
            continue
        if stat.S_ISLNK(info.st_mode) or (
            getattr(info, "st_file_attributes", 0)
            & getattr(stat, "FILE_ATTRIBUTE_REPARSE_POINT", 0x400)
        ):
            raise RuntimeError(f"Refusing linked/reparse path: {relative.as_posix()}")
        # In-place overwrites must not affect another file through a hard link.
        if stat.S_ISREG(info.st_mode) and info.st_nlink > 1:
            raise RuntimeError(f"Refusing hard-linked file: {relative.as_posix()}")
    if not path.resolve().is_relative_to(ROOT):
        raise RuntimeError(f"Path escapes workspace: {relative.as_posix()}")
    return path


def inventory(folder: Path) -> set[str]:
    """Walk only ordinary directories; never descend into a junction or symlink."""
    checked_path(folder)
    if not folder.exists():
        return set()
    if not folder.is_dir():
        raise RuntimeError(f"Expected directory: {folder.relative_to(ROOT)}")
    found = set()
    for entry in folder.iterdir():
        checked_path(entry)
        if entry.is_dir():
            found.update(f"{entry.name}/{child}" for child in inventory(entry))
        elif entry.is_file():
            found.add(entry.name)
        else:
            raise RuntimeError(f"Refusing non-file entry: {entry.relative_to(ROOT)}")
    return found


def reject_unexpected(actual: set[str], expected: set[str], label: str) -> None:
    unexpected = sorted(actual - expected)
    if unexpected:
        raise RuntimeError(f"Unexpected {label}; review manually, no files deleted: {unexpected}")


def read_required(path: Path) -> bytes:
    checked_path(path)
    if not path.is_file():
        raise FileNotFoundError(f"Missing required release input: {path.relative_to(ROOT)}")
    return path.read_bytes()


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def reject_credentials(payloads: dict[str, bytes]) -> None:
    # Catch high-confidence credential values without printing their contents.
    # Browser profiles, save exports, logs and .env files are excluded by path.
    patterns = (
        rb"-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----",
        rb"\bgh[pousr]_[A-Za-z0-9]{30,}\b",
        rb"\bgithub_pat_[A-Za-z0-9_]{40,}\b",
        rb"\bhf_[A-Za-z0-9]{30,}\b",
        rb"\b(?:AKIA|ASIA)[A-Z0-9]{16}\b",
        rb"(?i)\bBearer[ \t]+[A-Za-z0-9._~-]{30,}",
    )
    private_path_patterns = (
        rb"(?<![A-Za-z0-9])[A-Za-z]:[\\/]",
        rb"[/](?:Users|home)[/][A-Za-z0-9_.-]+[/]",
    )
    for name, data in payloads.items():
        if name.lower().endswith((".png", ".jpg", ".jpeg", ".webp")):
            continue
        if any(re.search(pattern, data) for pattern in patterns):
            raise RuntimeError(f"Possible credential in public input: {name}; inspect before release")
        if any(re.search(pattern, data) for pattern in private_path_patterns):
            raise RuntimeError(f"Possible local absolute path in public input: {name}; inspect before release")


def write_bytes(path: Path, data: bytes) -> None:
    checked_path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)


def write_zip(path: Path, payloads: dict[str, bytes], prefix: str = "") -> None:
    checked_path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
        for name, data in sorted(payloads.items()):
            info = zipfile.ZipInfo(prefix + name, date_time=(1980, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            archive.writestr(info, data, compresslevel=9)
    with zipfile.ZipFile(path) as archive:
        if set(archive.namelist()) != {prefix + name for name in payloads}:
            raise RuntimeError(f"Archive member mismatch: {path.name}")
        for name, data in payloads.items():
            if archive.read(prefix + name) != data:
                raise RuntimeError(f"Archive verification failed: {path.name}: {name}")


def main() -> None:
    # Preflight every input and output before creating or replacing any files.
    files = source_files()
    metadata = json.loads(read_required(ROOT / "package.json"))
    version = metadata["version"]
    if version != EXPECTED_VERSION:
        raise RuntimeError(f"This release script requires {EXPECTED_VERSION}; package.json says {version!r}")
    lock = json.loads(read_required(ROOT / "package-lock.json"))
    if lock.get("version") != version or lock.get("packages", {}).get("", {}).get("version") != version:
        raise RuntimeError("package-lock.json version does not match package.json")
    verification = json.loads(read_required(ROOT / "docs" / "verification.json"))
    if verification.get("version") != version:
        raise RuntimeError("Update verification.json to this release version after local QA, before packaging")
    stage = ROOT / "release" / f"github-upload-v{version}"
    static = ROOT / "release" / "modelscope-static"
    source_zip = ROOT / "release" / f"foldlight-islands-source-v{version}.zip"
    static_zip = ROOT / "release" / f"foldlight-islands-static-v{version}.zip"
    standalone = ROOT / "release" / f"foldlight-islands-v{version}.html"
    sums = ROOT / "release" / f"v{version}" / "SHA256SUMS.txt"
    manifest_path = ROOT / "artifacts" / "v42-upload-manifest.json"

    for folder in PUBLIC_FOLDERS:
        actual = {f"{folder}/{name}" for name in inventory(ROOT / folder)}
        expected = {name for name in files if name.startswith(folder + "/")}
        reject_unexpected(actual, expected, f"public input files under {folder}")
    reject_unexpected(inventory(stage), files, "staged files")
    static_names = inventory(static)
    reject_unexpected(static_names, set(STATIC_FILES), "Static files")
    if static_names != set(STATIC_FILES):
        raise RuntimeError("Static release requires exactly four root files; run npm run package first")
    public = {name: read_required(ROOT / name) for name in sorted(files)}
    deployed = {name: read_required(static / name) for name in STATIC_FILES}
    reject_credentials(public)
    reject_credentials({f"Static/{name}": data for name, data in deployed.items()})

    for target, source in (
        ("README.md", "deploy/README-static.md"),
        ("ms_deploy.json", "deploy/ms_deploy.static.json"),
        ("THIRD_PARTY_NOTICES.txt", "deploy/THIRD_PARTY_NOTICES.txt"),
    ):
        if deployed[target] != public[source]:
            raise RuntimeError(f"Static {target} is stale; run npm run package after final edits")
    html = deployed["index.html"].decode("utf-8")
    if not all(re.search(pattern, html, re.I) for pattern in (r"<html\b", r"<canvas\b", r"<script\b")):
        raise RuntimeError("Static index.html is not a complete game build")
    if re.search(r"<script\b[^>]*\bsrc\s*=", html, re.I) or re.search(
        r"<link\b(?=[^>]*\brel\s*=\s*['\"]stylesheet['\"])[^>]*\bhref\s*=", html, re.I
    ):
        raise RuntimeError("Static index.html still references an external script or stylesheet")
    build = read_required(ROOT / "dist" / "index.html").decode("utf-8")
    if "FOLDLIGHT THIRD-PARTY NOTICES" not in build:
        notices = public["deploy/THIRD_PARTY_NOTICES.txt"].decode("utf-8").replace("--", "—")
        build += f"\n<!-- FOLDLIGHT THIRD-PARTY NOTICES\n{notices}\n-->\n"
    if html != build:
        raise RuntimeError("Static HTML differs from the current dist build; run npm run package first")
    for path in [stage / name for name in files] + [source_zip, static_zip, standalone, sums, manifest_path]:
        checked_path(path)
        if path.exists() and not path.is_file():
            raise RuntimeError(f"Output path is not a regular file: {path.relative_to(ROOT)}")

    if source_files() != files:
        raise RuntimeError("Public source inventory changed during preparation; retry after edits finish")
    for name, data in public.items():
        if read_required(ROOT / name) != data:
            raise RuntimeError(f"Public source changed during preparation: {name}; retry after edits finish")

    for name, data in public.items():
        write_bytes(stage / name, data)
    if inventory(stage) != files:
        raise RuntimeError("Staged inventory changed during preparation; no archives written")
    manifest = []
    for name, original in public.items():
        staged = read_required(stage / name)
        if staged != original:
            raise RuntimeError(f"Staged content changed during preparation: {name}")
        manifest.append({"path": name, "bytes": len(staged), "sha256": sha256(staged)})
    write_zip(source_zip, public, "foldlight-islands/")
    write_zip(static_zip, deployed)
    write_bytes(standalone, deployed["index.html"])
    artifacts = [
        {"path": path.relative_to(ROOT).as_posix(), "bytes": path.stat().st_size, "sha256": sha256(read_required(path))}
        for path in (source_zip, static_zip, standalone)
    ]
    # Release downloads share one directory: use basenames for
    # `sha256sum -c SHA256SUMS.txt`, regardless of this file's local staging path.
    write_bytes(sums, "".join(f"{item['sha256']}  {Path(item['path']).name}\n" for item in artifacts).encode("utf-8"))
    write_bytes(manifest_path, (json.dumps(manifest, ensure_ascii=False, indent=2) + "\n").encode("utf-8"))
    print(json.dumps({"version": version, "sourceFiles": len(manifest), "staticFiles": len(deployed), "stage": stage.relative_to(ROOT).as_posix(), "artifacts": artifacts, "checksums": sums.relative_to(ROOT).as_posix(), "manifest": manifest_path.relative_to(ROOT).as_posix()}, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
