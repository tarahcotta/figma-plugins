// Builds code.js from src. Run: node plugins/figma/heuristic-review/build.mjs
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const here = dirname(fileURLToPath(import.meta.url));
await build({
  entryPoints: [join(here, 'src/code.ts')], outfile: join(here, 'code.js'), bundle: true, target: 'es2017', legalComments: 'none',
  banner: { js: '// Generated from src by build.mjs. Edit src, not this file.' },
});
console.log('heuristic-review: code.js built');
