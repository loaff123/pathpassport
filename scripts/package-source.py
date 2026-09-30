"""Build a source+offline release ZIP without hosting identity, credentials or dependencies."""
from pathlib import Path
import sys
import zipfile

root = Path(__file__).resolve().parent.parent
output = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else root.parent / 'PathPassport-0.1.0-Source.zip'
files = ['README.md', 'LICENSE', 'CONTRIBUTING.md', 'SECURITY.md', 'CHANGELOG.md',
         'package.json', 'package-lock.json', 'tsconfig.json', 'tsconfig.build.json',
         '.gitignore', '.prettierrc.json']
for folder in ['src', 'web', 'tests', 'scripts', 'docs', 'examples', '.github', 'dist']:
    files += [p.relative_to(root).as_posix() for p in (root / folder).rglob('*') if p.is_file()]
files += ['site-dist/PathPassport-Offline.html']
with zipfile.ZipFile(output, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
    for relative in sorted(set(files)):
        assert not any(part in ['.git', '.openai', 'node_modules', '.sites-runtime'] for part in Path(relative).parts)
        info = zipfile.ZipInfo('pathpassport/' + relative, (2026, 9, 30, 0, 0, 0))
        info.compress_type = zipfile.ZIP_DEFLATED
        info.external_attr = (0o100755 if relative == 'dist/cli.js' else 0o100644) << 16
        archive.writestr(info, (root / relative).read_bytes())
print(output)
