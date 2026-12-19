"""Export the current Learning Lean working tree. Requires Git and Python 3.8+.

Run Export-Source.cmd or python3 tools/export-source.py. The ZIP goes next
to the repository. It includes uncommitted edits and new files, so review
its contents before sharing. No Git history or ignored files are included.
"""
import os
from datetime import datetime
from pathlib import Path
import stat
import subprocess
import sys
from zipfile import ZIP_DEFLATED, ZipFile

ROOT = Path(__file__).resolve().parents[1]


def files(*flags):
    # NUL separators preserve spaces, Unicode and unusual file names.
    data = subprocess.check_output(
        ["git", "ls-files", "-z", "--exclude-standard", *flags], cwd=ROOT
    )
    return {os.fsdecode(name) for name in data.split(b"\0") if name}


def export():
    if not (ROOT / ".git").exists():
        raise SystemExit("Run the exporter inside the Learning Lean Git checkout.")

    # Git normally keeps listing tracked files even after they become ignored.
    names = files("--cached", "--others") - files("--cached", "--ignored")
    stamp = datetime.now().strftime("%Y-%m-%d_%H-%M-%S_%f")
    target = ROOT.with_name(f"{ROOT.name}_{stamp}.zip")
    count = 0
    # Exclusive creation keeps earlier exports safe, including on a name collision.
    output = target.open("xb")
    try:
        with output, ZipFile(output, "w", ZIP_DEFLATED, strict_timestamps=False) as archive:
            for name in sorted(names):
                path = ROOT / name
                try:
                    mode = path.lstat().st_mode
                except (FileNotFoundError, NotADirectoryError):
                    continue  # Deleted locally but still in the index.
                if not stat.S_ISREG(mode) or path.resolve() != path:
                    print(f"Skipped link or non-regular entry: {name}", file=sys.stderr)
                    continue
                archive.write(path, f"{ROOT.name}/{name}")
                count += 1
    except BaseException:
        target.unlink()
        raise
    print(f"Exported {count} files to {target}")


if __name__ == "__main__":
    try:
        export()
    except (OSError, subprocess.CalledProcessError) as error:
        sys.exit(f"Export failed: {error}")
