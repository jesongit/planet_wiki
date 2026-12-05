"""按客户端清单解析安装包和 Sophon 热更中的只读资源。"""
import csv
import hashlib
import json
from pathlib import Path


OBBS = ('ed.obb', 'ed_login.obb', 'cs.obb')


def read_json(path):
    return json.loads(path.read_text(encoding='utf-8-sig'))


def revision(path):
    value = read_json(path)
    if not value.get('revision'):
        raise ValueError(f'客户端版本缺少 revision：{path}')
    return int(value['revision']), value.get('branch')


def manifest(path):
    with path.open(encoding='utf-8-sig', newline='') as handle:
        result = {}
        for row in csv.DictReader(handle):
            name = row['FilePath']
            if (not name or Path(name).anchor or ':' in name or '\\' in name
                    or '..' in Path(name).parts or name in result):
                raise ValueError(f'无效或重复的资源路径：{path}，{name}')
            result[name] = (int(row['FileSize']), row['md5'].lower())
        return result


class ClientLayout:
    def __init__(self, install):
        data = Path(install) / 'PetitPlanet_Data'
        self.base = data / 'StreamingAssets'
        self.persistent = data / 'Persistent'
        self.version_dir = None
        self.revision_path = self.base / 'res_revision.json'
        self.revision, self.branch = revision(self.revision_path)
        self.base_revision = self.revision
        versions = self.persistent / 'versions'
        # 目录编号不是资源版本。仅采用本分支、严格更新且下载已结束的资源。
        for path in sorted(versions.glob('*/res_revision.json')):
            number, branch = revision(path)
            if branch and branch == self.branch and number > self.revision:
                self.revision, self.version_dir, self.revision_path = number, path.parent, path
        self.resource_root = self.persistent if self.version_dir else self.base
        self.versions_path = self.revision_path.with_name('res_versions.json')
        self.data_revision = None
        self.entries = {}
        self.installed = {}
        if self.version_dir:
            state = versions / 'installed_packages.json'
            if state.exists() and read_json(state).get('downloading'):
                raise ValueError(f'客户端仍在下载热更：{state}')
            self.entries = manifest(self.versions_path)
            # 数据清单补充配置块；两份清单都有 cs.obb 时，实物匹配数据清单。
            data_versions = self.version_dir / 'data_versions.json'
            data_revision = self.version_dir / 'data_revision.json'
            if data_revision.exists():
                self.data_revision, branch = revision(data_revision)
                if branch != self.branch:
                    raise ValueError(f'数据清单与资源清单分支不同：{data_revision}')
            if data_versions.exists() or self.data_revision is not None:
                self.entries.update(manifest(data_versions))
            self.installed = manifest(self.base / 'res_versions.json')

    def resource(self, name):
        if not self.version_dir:
            return self.base / name
        if name not in self.entries:
            raise FileNotFoundError(f'生效清单缺少资源：{name}')
        signature = self.entries[name]
        hot = self.persistent / name
        if hot.is_file():
            path = hot
        elif self.installed.get(name) == signature:
            path = self.base / name
        else:
            raise FileNotFoundError(f'缺少热更资源：{hot}')
        if path.stat().st_size != signature[0]:
            raise ValueError(f'文件大小与热更清单不符：{path}')
        return path

    def obb(self, name):
        return self.resource('GenerateAssets/' + name)

    def block(self, name):
        if name == '0.blk':
            return self.resource('AssetBundle/0.blk')
        if '/' in name:
            return self.resource(name if name.startswith('AssetBundle/') else 'AssetBundle/' + name)
        if self.version_dir:
            matches = [k for k in self.entries if k.startswith('AssetBundle/blocks/') and k.endswith('/' + name)]
        else:
            matches = [p.relative_to(self.base).as_posix() for p in (self.base / 'AssetBundle/blocks').rglob(name)]
        if not matches:
            raise FileNotFoundError(f'找不到资源块：{name}')
        if len(matches) > 1:
            raise ValueError(f'同名块需要指定相对路径：{matches}')
        return self.resource(matches[0])

    def videos(self):
        entries = self.entries if self.version_dir else manifest(self.versions_path)
        return {name: signature for name, signature in entries.items()
                if name.startswith('GenerateAssets/VideoAssets/')}

    def files(self, prefix, suffix):
        if self.version_dir:
            return [self.resource(k) for k in self.entries if k.startswith(prefix + '/') and k.endswith(suffix)]
        return list((self.base / prefix).rglob('*' + suffix))

    def relative(self, path, prefix):
        root = self.persistent if path.is_relative_to(self.persistent) else self.base
        return path.relative_to(root / prefix).as_posix()

    def verify(self):
        for name in OBBS:
            path = self.obb(name)
            if not path.is_file():
                raise FileNotFoundError(f'客户端缺少 {path}')
        if not self.versions_path.is_file():
            raise FileNotFoundError(self.versions_path)
        if not self.block('0.blk').is_file():
            raise FileNotFoundError('客户端缺少 AssetBundle/0.blk')
        if self.version_dir:
            for name, (_, md5) in self.entries.items():
                if name.startswith(('AssetBundle/', 'GenerateAssets/')):
                    path = self.resource(name)
                    if path.is_relative_to(self.persistent):
                        with path.open('rb') as handle:
                            if hashlib.file_digest(handle, 'md5').hexdigest() != md5:
                                raise ValueError(f'文件摘要与热更清单不符：{path}')

    def provenance(self):
        return dict(hot_update=bool(self.version_dir), base_revision=self.base_revision, data_revision=self.data_revision,
                    persistent_version=self.version_dir.relative_to(self.persistent).as_posix() if self.version_dir else None,
                    obb_paths={name: self.obb(name).relative_to(self.base.parent).as_posix() for name in OBBS})
