#!/usr/bin/env python3
# SPDX-License-Identifier: MPL-2.0
"""Collect reproducible license evidence for the pinned default WASM build.

Requires Python 3.11+, Rust/Cargo from rust-toolchain.toml, and the crate
archives fetched by a locked upstream build. Does not approve any license.
"""

import argparse
import csv
import hashlib
import io
import json
import os
from pathlib import Path
import re
import subprocess
import tarfile
import tomllib

ROOT = Path(__file__).resolve().parents[1]
ARCHIVE = ROOT / "third_party/veilid-v0.6.0.tar.gz"
SOURCE_SHA = "b59d8bad1e159831a54b0c00d0a77f38eb94e49b90b19df37320158dc518e587"
TARGET = "wasm32-unknown-unknown"

# Explicit proposed elections for the reviewed expressions. Do not silently
# approve new expressions, or interpret an AND expression as an OR.
ELECTIONS = {
    "MIT": "MIT",
    "Apache-2.0": "Apache-2.0",
    "MIT OR Apache-2.0": "MIT",
    "Apache-2.0 OR MIT": "MIT",
    "Apache-2.0/MIT": "MIT",
    "MIT/Apache-2.0": "MIT",
    "Apache-2.0 / MIT": "MIT",
    "Apache-2.0 OR MIT OR Zlib": "MIT",
    "BSD-2-Clause OR Apache-2.0 OR MIT": "MIT",
    "BSD-3-Clause": "BSD-3-Clause",
    "CC0-1.0 OR Apache-2.0 OR Apache-2.0 WITH LLVM-exception": "Apache-2.0",
    "CC0-1.0 OR MIT-0 OR Apache-2.0": "MIT-0",
    "(MIT OR Apache-2.0) AND Unicode-3.0": "MIT AND Unicode-3.0",
    "MPL-2.0": "MPL-2.0",
    "MPL-2.0 OR MIT OR Apache-2.0": "MIT",
    "Unicode-3.0": "Unicode-3.0",
    "Unlicense": "Unlicense",
    "Unlicense OR MIT": "MIT",
    "Zlib": "Zlib",
}

# Retain exact registry source packages for MPL-only dependencies, plus the
# small dual/triple-licensed Veilid database crates for source availability.
SOURCE_CRATES = {"option-ext", "indent", "keyvaluedb", "keyvaluedb-web", "keyvaluedb-memorydb"}


def sha(data):
    return hashlib.sha256(data).hexdigest()


def write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)


def cargo_tree(source, edges):
    return subprocess.check_output(
        ["cargo", "tree", "--locked", "--offline", "-p", "veilid-wasm",
         "--target", TARGET, "--edges", edges, "--prefix", "none",
         "--format", "{p}|{l}"],
        cwd=source, text=True,
    )


def parse_tree(tree):
    rows = {}
    for line in tree.splitlines():
        # Cargo adds (*) for already displayed subtrees. Workspace packages
        # also include an absolute path that is deliberately not retained.
        package, license_expr = line.rsplit("|", 1)
        name, version = re.match(r"^([\w-]+) v([^ ]+)", package).groups()
        key = (name, version)
        value = license_expr.removesuffix(" (*)").strip()
        if key in rows and rows[key] != value:
            raise ValueError(f"Inconsistent license for {key}")
        rows[key] = value
    return rows


def is_notice(path):
    name = Path(path).name
    return bool(re.match(
        r"^(?:licen[cs]e|copying|copyright|notice|unlicense|authors)(?:$|[._-])",
        name, re.I,
    )) or any(part.lower() == "licenses" for part in Path(path).parts[:-1])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, required=True, help="Extracted pinned Veilid workspace")
    parser.add_argument("--output", type=Path, required=True, help="New evidence directory")
    parser.add_argument("--supplemental", type=Path, default=ROOT / "third_party/rust-licenses/supplemental")
    parser.add_argument("--cargo-messages", type=Path, help="Optional saved output of the exact locked size build with --message-format=json")
    args = parser.parse_args()
    source, output = args.source.resolve(), args.output.resolve()
    if output.exists():
        raise SystemExit("Output already exists; choose a fresh directory.")
    assert sha(ARCHIVE.read_bytes()) == SOURCE_SHA, "Unexpected upstream source archive"
    lock = (source / "Cargo.lock").read_bytes()
    with tarfile.open(ARCHIVE, "r:gz") as archive:
        lock_member = next(m for m in archive.getmembers() if len(Path(m.name).parts) == 2 and m.name.endswith("/Cargo.lock"))
        assert lock == archive.extractfile(lock_member).read(), "Cargo.lock differs from pinned archive"
    locked = {(p["name"], p["version"]): p for p in tomllib.loads(lock.decode())["package"]}
    rustc = subprocess.check_output(["rustc", "--version"], cwd=source, text=True).strip()
    if not rustc.startswith("rustc 1.95.0 "):
        raise SystemExit("Use the pinned Rust 1.95.0 toolchain")
    runtime_tree = cargo_tree(source, "normal,no-proc-macro")
    build_tree = cargo_tree(source, "normal,build")
    runtime, full = parse_tree(runtime_tree), parse_tree(build_tree)
    assert runtime.keys() <= full.keys()
    for k in runtime:
        assert runtime[k] == full[k]
    # Cargo's compiler messages cross-check the resolved package inventory
    # against the actual target and host artifacts. Cached builds also emit
    # compiler-artifact records. This does not prove which bytes survive LTO.
    messages = args.cargo_messages.read_text() if args.cargo_messages else subprocess.check_output(
        ["cargo", "build", "--locked", "--offline",
         "--target", TARGET, "--profile", "size", "--message-format=json"],
        cwd=source / "veilid-wasm", text=True,
    )
    artifacts = {}
    finished = False
    for line in messages.splitlines():
        # Upstream shell-script output may contain non-JSON status lines.
        if not line.startswith("{"):
            continue
        message = json.loads(line)
        if message["reason"] == "build-finished":
            finished = message["success"]
        if message["reason"] != "compiler-artifact":
            continue
        package_id = message["package_id"]
        identity = package_id.rsplit("#", 1)[1]
        if "@" in identity:
            name, version = identity.rsplit("@", 1)
        elif package_id.startswith("path+"):
            name = Path(message["manifest_path"]).parent.name
            version = identity
        else:
            raise ValueError(f"Unexpected Cargo package ID: {package_id}")
        key = (name, version)
        target = "wasm" if any(TARGET in Path(f).parts for f in message["filenames"]) else "host"
        row = artifacts.setdefault(key, {"name": name, "version": version, "artifacts": []})
        item = {"platform": target, "kind": message["target"]["kind"], "features": sorted(message["features"])}
        if item not in row["artifacts"]:
            row["artifacts"].append(item)
    assert finished, "Cargo did not report a successful build"
    assert artifacts.keys() == full.keys(), "Compiler artifact graph differs from Cargo tree"
    wasm_packages = {key for key, row in artifacts.items() if any(item["platform"] == "wasm" for item in row["artifacts"])}
    assert wasm_packages == runtime.keys(), "Compiler WASM artifact graph differs from normal Cargo tree"
    output.mkdir(parents=True)
    write(output / "compiled-artifacts.json", (json.dumps(
        [{**artifacts[k], "artifacts": sorted(artifacts[k]["artifacts"], key=lambda a: (a["platform"], a["kind"], a["features"]))} for k in sorted(artifacts)], indent=2, ensure_ascii=False
    ) + "\n").encode())
    for name, tree in [("runtime-tree.txt", runtime_tree), ("build-tree.txt", build_tree)]:
        write(output / name, tree.replace(str(source), "<upstream>").encode())
    cargo_home = Path(os.environ.get("CARGO_HOME", Path.home() / ".cargo"))
    supplements = args.supplemental.resolve()
    origins = {}
    if (supplements / "origins.json").is_file():
        origins = json.loads((supplements / "origins.json").read_text())
        for relative, info in origins.items():
            src = supplements / relative
            data = src.read_bytes()
            assert sha(data) == info["sha256"], f"Supplemental evidence changed: {relative}"
            write(output / "supplemental" / relative, data)
        write(output / "supplemental/origins.json", (supplements / "origins.json").read_bytes())
    # Rust's own notice bundle is separate from the Cargo.lock dependency graph.
    sysroot = Path(subprocess.check_output(["rustc", "--print", "sysroot"], cwd=source, text=True).strip())
    docs = sysroot / "share/doc/rust"
    notice = docs / "COPYRIGHT-library.html"
    if not notice.is_file():
        raise SystemExit("Rust standard library copyright report is missing from sysroot")
    write(output / "rust-stdlib/COPYRIGHT-library.html", notice.read_bytes())
    for license_path in sorted((docs / "licenses").glob("*.txt")):
        write(output / "rust-stdlib/licenses" / license_path.name, license_path.read_bytes())

    rows = []
    for (name, version), expr in sorted(full.items()):
        lock_entry = locked[(name, version)]
        crate = f"{name}-{version}"
        scope = "wasm-normal" if (name, version) in runtime else "build-only"
        evidence = []
        checksum = lock_entry.get("checksum")
        if checksum:
            assert lock_entry["source"] == "registry+https://github.com/rust-lang/crates.io-index"
            caches = list((cargo_home / "registry/cache").glob(f"*/{crate}.crate"))
            matches = [p for p in caches if sha(p.read_bytes()) == checksum]
            if not matches:
                raise SystemExit(f"Missing checked registry archive: {crate}")
            data = matches[0].read_bytes()
            with tarfile.open(fileobj=io.BytesIO(data), mode="r:gz") as tar:
                pkg = tomllib.loads(tar.extractfile(f"{crate}/Cargo.toml").read().decode())["package"]
                assert pkg["name"] == name and pkg["version"] == version
                assert pkg.get("license", "") == expr
                for m in tar.getmembers():
                    parts = Path(m.name).parts
                    if not m.isfile() or not parts or parts[0] != crate or ".." in parts:
                        continue
                    relative = Path(*parts[1:])
                    if is_notice(relative) or str(relative) == pkg.get("license-file"):
                        dest = Path("crates") / crate / relative
                        write(output / dest, tar.extractfile(m).read())
                        evidence.append(dest.as_posix())
                # Preserve actual README for packages lacking standalone license texts,
                # as the readme sometimes identifies the license and copyright holder.
                if not evidence:
                    for m in tar.getmembers():
                        if m.isfile() and re.fullmatch(re.escape(crate) + r"/README(?:\.[\w-]+)?", m.name, re.I):
                            dest = Path("crates") / crate / Path(m.name).name
                            write(output / dest, tar.extractfile(m).read())
                            evidence.append(dest.as_posix())
                if name in SOURCE_CRATES or (scope == "wasm-normal" and expr == "MPL-2.0"):
                    write(output / "source" / f"{crate}.crate", data)
            origin = f"https://static.crates.io/crates/{name}/{crate}.crate"
            repository = pkg.get("repository", "")
            authors = pkg.get("authors", [])
        else:
            assert name in {"veilid-wasm", "veilid-core", "veilid-core-optimized", "veilid-tools"}
            origin = "../veilid-v0.6.0.tar.gz"
            repository = "https://gitlab.com/veilid/veilid"
            authors = ["Veilid Team <contact@veilid.com>"]
            evidence.append("../veilid-v0.6.0.tar.gz!/LICENSE")
        # Supplemental notices are independently sourced and individually hashed.
        # Database crates share the license texts from the same upstream commit.
        supplement_crate = "keyvaluedb-0.2.8" if name in {"keyvaluedb-web", "keyvaluedb-memorydb"} and version == "0.2.8" else crate
        extra = ["supplemental/" + p for p in sorted(origins)
                 if p.startswith(supplement_crate + "/")]
        has_license = any(is_notice(p) for p in evidence) or bool(extra) or not checksum
        rows.append({
            "name": name, "version": version, "scope": scope, "declared": expr,
            "proposed_election": ("Apache-2.0" if name == "bosion" and expr == "Apache-2.0 OR MIT" else ELECTIONS.get(expr, "")),
            "source": origin, "sha256": checksum, "repository": repository,
            "authors": authors, "notice_files": evidence + extra,
            "notice_status": "collected" if has_license else "missing",
        })
    # Keep full expressions, not merely the proposed license choice.
    inventory = {
        "schema": 1, "target": TARGET, "rustc": rustc,
        "upstream_source_sha256": SOURCE_SHA, "cargo_lock_sha256": sha(lock),
        "scope": "Cargo target normal graph; build-only = normal+build minus normal/no-proc-macro. Not a post-LTO symbol attribution.",
        "packages": rows,
    }
    write(output / "inventory.json", (json.dumps(inventory, indent=2, ensure_ascii=False) + "\n").encode())
    with (output / "inventory.csv").open("w", encoding="utf-8", newline="") as out:
        fields = ["name", "version", "scope", "declared", "proposed_election", "notice_status", "sha256", "source", "repository", "authors", "notice_files"]
        writer = csv.DictWriter(out, fieldnames=fields)
        writer.writeheader()
        for row in rows:
            writer.writerow({**row, "authors": "; ".join(row["authors"]), "notice_files": "; ".join(row["notice_files"])})
    entries = [f"{sha(p.read_bytes())}  {p.relative_to(output).as_posix()}" for p in sorted(output.rglob("*")) if p.is_file()]
    write(output / "SHA256SUMS", ("\n".join(entries) + "\n").encode())
    missing = [r for r in rows if r["notice_status"] == "missing" or not r["proposed_election"]]
    print(f"{len(runtime)} normal WASM packages, {len(full)-len(runtime)} additional build/proc-macro packages; {len(missing)} evidence or expression gaps")
    if missing:
        for row in missing:
            print(row["name"], row["version"], row["declared"], row["notice_status"])
        raise SystemExit(1)


if __name__ == "__main__":
    main()
