"""Content fingerprints for site datasets and their build inputs."""
import hashlib
import json
from datetime import timezone
from pathlib import Path


def compute_metadata_hash(files: dict[str, str]) -> str:
    digest = hashlib.sha256()
    for path, checksum in sorted(files.items()):
        digest.update(f'{path}\n{checksum}\n'.encode('utf8'))
    return digest.hexdigest()


def file_digest(path):
    with path.open('rb') as source:
        return hashlib.file_digest(source, 'sha256').hexdigest()


def build_data_version(public_data_dir, game_info, sources, *, now) -> dict:
    files = {p.name: file_digest(p) for p in sorted(Path(public_data_dir).glob('*.json'))
             if p.name not in ('meta.json', 'events.json')}
    digest = compute_metadata_hash(files)
    return dict(id=f"{game_info['revision']}-{digest[:12]}", schemaVersion=2,
                metadataHash=digest, generatedAt=now.astimezone(timezone.utc).isoformat(
                    timespec='seconds').replace('+00:00', 'Z'),
                game=game_info, sources=sources, files=files)


def write_manifest(data_src_dir, l1_files, data_version):
    root = Path(data_src_dir)
    inputs = {Path(name).as_posix(): file_digest(root / name) for name in l1_files}
    (root / 'metadata-manifest.json').write_text(
        json.dumps(dict(dataVersion=data_version, inputs=inputs), ensure_ascii=False, indent=2) + '\n',
        encoding='utf8')
