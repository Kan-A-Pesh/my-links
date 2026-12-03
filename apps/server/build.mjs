import { readFileSync } from 'node:fs';
import { build } from 'esbuild';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
// Runtime dependencies stay external (installed in the image); the workspace
// package @my-links/shared is TypeScript source and gets bundled.
const external = Object.keys(pkg.dependencies).filter((d) => !d.startsWith('@my-links/'));

await build({
  entryPoints: ['src/index.ts'],
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  outfile: 'dist/index.js',
  sourcemap: true,
  external,
});
