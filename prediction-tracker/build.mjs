// Builds code.js from widget-src. Run: node plugins/figma/prediction-tracker/build.mjs
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const here = dirname(fileURLToPath(import.meta.url));
await build({
  entryPoints: [join(here, 'widget-src/code.tsx')], outfile: join(here, 'code.js'), bundle: true, target: 'es2017',
  jsxFactory: 'figma.widget.h', jsxFragment: 'figma.widget.Fragment', legalComments: 'none',
  banner: { js: '// Generated from widget-src by build.mjs. Edit widget-src, not this file.' },
});
console.log('prediction-tracker: code.js built');
