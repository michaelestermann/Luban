#!/usr/bin/env node

const _ = require('lodash');
const fs = require('fs');
const path = require('path');
const ts = require('typescript');

// Ensure running from repository root so globs resolve correctly even when invoked in output/
try {
  const repoRoot = path.resolve(__dirname, '..');
  if (process.cwd() !== repoRoot) {
    process.chdir(repoRoot);
  }
} catch (_) {}

// Copy necessary properties from 'package.json' to 'src/package.json'
const pkg = require('../package.json');
const pkgApp = require('../src/package.json');

const files = fs.globSync([
    'src/*.{ts,js}',
    'src/server/**/*.{ts,js,jsx}',
    'src/shared/**/*.{ts,js,jsx}',
    'packages/**/*.ts',
], {
    exclude: (f) => f === 'src/shared/lib/FontManager.js' || f.split(path.sep).includes('node_modules'),
});

// Package names imported or required by the given files
function findImports(paths) {
    const names = new Set();
    for (const file of paths) {
        const info = ts.preProcessFile(fs.readFileSync(file, 'utf8'), true, true);
        for (const { fileName } of info.importedFiles) {
            if (!fileName.startsWith('.') && !path.isAbsolute(fileName)) {
                const parts = fileName.split('/');
                names.add(fileName.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0]);
            }
        }
    }
    return [...names];
}
const deps = [
    '@babel/runtime', // 'babel-runtime' is required for electron app
    'debug', // 'debug' is required for electron app
    '@electron/remote', // '@electron/remote/main' is required
    '@sentry/electron',
    'socket.io-client' // luban-mcp (src/agent-mcp) runs from the app bundle
].concat(findImports(files)).sort();

pkgApp.name = pkg.name;
pkgApp.version = pkg.version;
pkgApp.homepage = pkg.homepage;
pkgApp.author = pkg.author;
pkgApp.license = pkg.license;
pkgApp.repository = pkg.repository;

// Copy only Node.js dependencies to application package.json
pkgApp.dependencies = _.pick(pkg.dependencies, deps);
// Keep the security overrides for transitive dependencies in the packaged app as well
// (electron-builder installs the app dependencies from this package.json without the root lock file)
if (pkg.overrides) {
    pkgApp.overrides = pkg.overrides;
} else {
    delete pkgApp.overrides;
}
pkgApp.config = pkg.config;

const target = path.resolve(__dirname, '../src/package.json');
const content = JSON.stringify(pkgApp, null, 2);
fs.writeFileSync(target, `${content}\n`, 'utf8');
