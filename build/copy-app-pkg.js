#!/usr/bin/env node
const fs = require('fs');
const path = require('path');

function ensureDirSync(dir) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

(function main() {
  const srcPkg = path.resolve(__dirname, '../src/package.json');
  const distDir = path.resolve(__dirname, '..', process.argv[2] || 'dist/Luban');
  const distSrcDir = path.join(distDir, 'src');

  // 1) dist/Luban/package.json — used by electron-builder as the app package
  //    (also keeps installing app deps inside dist/Luban from walking up to the
  //    root package.json and triggering its postinstall scripts)
  // 2) dist/Luban/src/package.json — imported by main.js via `./package.json`
  ensureDirSync(distDir);
  ensureDirSync(distSrcDir);

  const rootDest = path.join(distDir, 'package.json');
  const srcDest = path.join(distSrcDir, 'package.json');
  fs.copyFileSync(srcPkg, rootDest);
  fs.copyFileSync(srcPkg, srcDest);

  // 3) src/agent-mcp — luban-mcp, run by AI clients with Electron's Node (ELECTRON_RUN_AS_NODE)
  const agentSrc = path.resolve(__dirname, '../src/agent-mcp');
  const agentDest = path.join(distSrcDir, 'agent-mcp');
  ensureDirSync(agentDest);
  fs.readdirSync(agentSrc).forEach((file) => fs.copyFileSync(path.join(agentSrc, file), path.join(agentDest, file)));
  console.log(`Copied ${agentSrc} -> ${agentDest}`);

  console.log(`Copied ${srcPkg} -> ${rootDest}`);
  console.log(`Copied ${srcPkg} -> ${srcDest}`);
})();
