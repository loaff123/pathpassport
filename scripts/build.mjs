import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import { mkdir, readFile, writeFile, chmod } from 'node:fs/promises';
import { createHash } from 'node:crypto';
execFileSync(
  process.execPath,
  [createRequire(import.meta.url).resolve('typescript/bin/tsc'), '-p', 'tsconfig.build.json'],
  { stdio: 'inherit' },
);
await mkdir('dist', { recursive: true });
await mkdir('site-dist', { recursive: true });
await build({
  entryPoints: ['src/cli.ts', 'src/core.ts', 'src/zip.ts', 'src/report.ts'],
  outdir: 'dist',
  platform: 'node',
  format: 'esm',
  bundle: true,
  target: 'node22',
  sourcemap: true,
});
await chmod('dist/cli.js', 0o755);
const app = await build({
  entryPoints: ['web/main.ts'],
  bundle: true,
  write: false,
  format: 'iife',
  platform: 'browser',
  target: 'es2022',
  minify: true,
});
const js = app.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const css = await readFile('web/styles.css', 'utf8');
let html = await readFile('web/index.html', 'utf8');
html = html.replace('/*STYLE*/', () => css).replace('/*SCRIPT*/', () => js);
// The HTML parser normalizes newlines before the browser checks the CSP hash.
html = html.replace(/\r\n?/g, '\n');
const inlineScript = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const sha = createHash('sha256').update(inlineScript).digest('base64');
html = html.replace(
  /<meta charset="UTF-8"\s*\/?>/i,
  `<meta charset="UTF-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-${sha}'; style-src 'unsafe-inline'; img-src data:; connect-src 'none'; base-uri 'none'; form-action 'none'">`,
);
await writeFile('site-dist/index.html', html);
await writeFile(
  'site-dist/PathPassport-Offline.html',
  html.replace(
    /<a\s+href="\.\/PathPassport-(?:Offline\.html|0\.1\.0-Source\.zip)"\s+download>[\s\S]*?<\/a\s*>/g,
    '',
  ),
);
console.log('Built CLI, shared core and self-contained offline app.');
