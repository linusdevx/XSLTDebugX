import { buildSync } from 'esbuild';

export function buildWorker(outfile = 'lib/execution-worker.js') {
  buildSync({
    entryPoints: ['js/execution-worker.js'], bundle: true, format: 'iife',
    platform: 'browser', target: 'es2020', minify: true, outfile,
  });
}

if (process.argv[1]?.endsWith('build-worker.mjs')) buildWorker();
