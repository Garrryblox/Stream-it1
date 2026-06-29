/**
 * Build script for MyStreams Nuvio providers.
 * Bundles src/<name>/index.js → providers/<name>.js
 * Transpiles async/await → generator functions for Hermes compatibility.
 *
 * Usage:
 *   node build.js              — build all providers
 *   node build.js mystreams    — build specific provider
 *   node build.js --watch      — watch mode
 */

const esbuild = require('esbuild');
const path = require('path');
const fs = require('fs');

const args = process.argv.slice(2);
const watchMode = args.includes('--watch');
const targetProvider = args.find(a => !a.startsWith('--'));

// Get list of providers to build
const srcDir = path.join(__dirname, 'src');
let providers = [];

if (targetProvider) {
  providers = [targetProvider];
} else {
  providers = fs.readdirSync(srcDir).filter(d => {
    return fs.statSync(path.join(srcDir, d)).isDirectory();
  });
}

if (providers.length === 0) {
  console.error('No providers found in src/');
  process.exit(1);
}

async function build(providerName) {
  const entryPoint = path.join(__dirname, 'src', providerName, 'index.js');
  const outFile = path.join(__dirname, 'providers', providerName + '.js');

  if (!fs.existsSync(entryPoint)) {
    console.error(`Entry point not found: ${entryPoint}`);
    return;
  }

  try {
    await esbuild.build({
      entryPoints: [entryPoint],
      outfile: outFile,
      bundle: true,
      platform: 'browser',   // no Node built-ins — Hermes is browser-like
      format: 'cjs',
      target: ['es5'],        // transpile async/await for Hermes
      minify: false,
      sourcemap: false,
      watch: watchMode ? {
        onRebuild(error) {
          if (error) console.error(`[${providerName}] Build failed:`, error);
          else console.log(`[${providerName}] Rebuilt successfully`);
        }
      } : false,
    });
    console.log(`✓ Built ${providerName} → providers/${providerName}.js`);
  } catch (err) {
    console.error(`✗ Failed to build ${providerName}:`, err.message);
    process.exit(1);
  }
}

// Ensure output directory exists
if (!fs.existsSync(path.join(__dirname, 'providers'))) {
  fs.mkdirSync(path.join(__dirname, 'providers'));
}

Promise.all(providers.map(build)).then(() => {
  if (watchMode) {
    console.log('Watching for changes...');
  }
});
