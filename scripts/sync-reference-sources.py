#!/usr/bin/env python3
"""Explicit, read-only upstream sync. No merge, install, dependency pin or execution.
Uses gh for metadata and codeload for fixed-commit source archives. Snapshots live
outside the working tree and include git-blob verification. Requires gh and curl.
"""
import argparse
import concurrent.futures
import datetime
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import shutil
import subprocess
import tarfile
import tempfile

ROOT = Path(__file__).resolve().parent.parent

def api(path):
    return json.loads(subprocess.check_output(['gh', 'api', path], timeout=90))

def sync(spec, cache, previous):
    repo = spec['repository']
    if len(repo.split('/')) != 2 or any(not part.replace('-', '').replace('_', '').replace('.', '').isalnum() for part in repo.split('/')):
        raise ValueError('Invalid repository identifier')
    head = api(f'repos/{repo}/commits/HEAD')
    sha = head['sha']
    baseline = previous.get(repo, {}).get('head') or spec.get('baseline')
    metadata = {'repository': repo, 'head': sha, 'tree': head['commit']['tree']['sha'],
                'commitDate': head['commit']['committer']['date'], 'title': head['commit']['message'].splitlines()[0],
                'baseline': baseline, 'baselineKind': 'previous-sync' if repo in previous else spec['baselineKind']}
    if baseline:
        comparison = api(f'repos/{repo}/compare/{baseline}...{sha}')
        metadata.update(comparison={k: comparison[k] for k in ['status', 'ahead_by', 'behind_by', 'total_commits']},
                        commits=[{'sha': c['sha'], 'title': c['commit']['message'].splitlines()[0]} for c in comparison['commits']],
                        changedFiles=[{'path': f['filename'], 'status': f['status']} for f in comparison.get('files', [])],
                        diffPossiblyTruncated=len(comparison.get('files', [])) >= 300 or len(comparison['commits']) < comparison['total_commits'])
    tree = api(f'repos/{repo}/git/trees/{sha}?recursive=1')
    if tree.get('truncated'):
        raise RuntimeError(f'{repo}: recursive tree truncated; refusing incomplete verification')
    expected = {e['path']: e for e in tree['tree'] if e['type'] == 'blob'}
    destination = cache / repo.replace('/', '--') / sha
    destination.parent.mkdir(parents=True, exist_ok=True)
    # Re-download into staging; an existing immutable snapshot is verified, never reset.
    with tempfile.TemporaryDirectory(prefix='reference-stage-', dir=destination.parent) as temporary:
        stage = Path(temporary)
        archive = stage / 'source.tar.gz'
        subprocess.run(['curl', '-fL', '--silent', '--show-error', '--retry', '2', '--max-time', '180', '--max-filesize', str(512*1024*1024),
                        f'https://codeload.github.com/{repo}/tar.gz/{sha}', '-o', str(archive)], check=True, timeout=200)
        source = stage / 'source'
        source.mkdir()
        hashes, skipped = {}, []
        total = 0
        with tarfile.open(archive, 'r:gz') as tar:
            for entry in tar:
                path = PurePosixPath(entry.name)
                relative = PurePosixPath(*path.parts[1:])
                if path.is_absolute() or '..' in relative.parts:
                    raise RuntimeError('Unsafe archive path')
                if not entry.isfile():
                    if entry.issym() or entry.islnk(): skipped.append(str(relative))
                    continue
                total += entry.size
                if total > 2*1024*1024*1024: raise RuntimeError('Expanded snapshot exceeds 2 GiB limit')
                name = str(relative)
                data = tar.extractfile(entry).read()
                digest = hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()
                if name not in expected or digest != expected[name]['sha']:
                    raise RuntimeError(f'Git blob verification failed: {repo}/{name}')
                target = source.joinpath(*relative.parts)
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_bytes(data)
                hashes[name] = digest
        verification = {'commit': sha, 'files': hashes, 'omittedBlobs': sorted(set(expected)-set(hashes)), 'skippedLinks': skipped,
                        'submodules': [e['path'] for e in tree['tree'] if e['type']=='commit']}
        encoded = (json.dumps(verification, sort_keys=True, indent=2)+'\n').encode()
        (source / '.lingora-source-manifest.json').write_bytes(encoded)
        if destination.exists():
            for name, digest in hashes.items():
                existing = (destination / name).read_bytes()
                if hashlib.sha1(b'blob '+str(len(existing)).encode()+b'\0'+existing).hexdigest() != digest:
                    raise RuntimeError(f'Existing snapshot modified; preserved without overwrite: {destination/name}')
        else:
            source.rename(destination)
        metadata.update(sourceDirectory=str(destination), filesVerified=len(hashes), sourceBytes=total,
                        archiveSha256=hashlib.sha256(archive.read_bytes()).hexdigest(),
                        manifestSha256=hashlib.sha256(encoded).hexdigest(),
                        omittedBlobs=verification['omittedBlobs'], skippedLinks=skipped, submodules=verification['submodules'])
    print(f"Synced {repo}@{sha[:12]}: {metadata['filesVerified']} files", flush=True)
    return metadata

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, default=ROOT/'docs/research/data/reference-sources-latest.json')
    parser.add_argument('--cache', type=Path, default=Path.home()/'.agent-reach/references/lingora')
    args = parser.parse_args()
    specs = json.loads((ROOT/'config/reference-sources.json').read_text())['repositories']
    previous = {r['repository']: r for r in json.loads(args.output.read_text()).get('repositories', [])} if args.output.exists() else {}
    args.cache.mkdir(parents=True, exist_ok=True)
    with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
        rows = list(pool.map(lambda spec: sync(spec, args.cache.resolve(), previous), specs))
    output = {'schemaVersion': 1, 'checkedAt': datetime.datetime.now(datetime.timezone.utc).isoformat(),
              'scope': 'Pinned source snapshots; no upstream execution, model download, dependency upgrade or merge', 'repositories': rows}
    args.output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(mode='w', dir=args.output.parent, delete=False) as temporary:
        json.dump(output, temporary, indent=2, ensure_ascii=False); temporary.write('\n'); tempname=temporary.name
    os.replace(tempname, args.output)
    print(f'Manifest: {args.output}', flush=True)

if __name__ == '__main__': main()
