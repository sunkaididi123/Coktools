const path = require('node:path');
const { check, readJson } = require('./customer-artifacts.cjs');
const [directory, config] = process.argv.slice(2);
if (!directory || !config) throw new Error('Provide release directory and tauri.conf.json');
const manifest = check(path.resolve(directory), readJson(config), { complete: process.argv.includes('--complete') });
console.log(JSON.stringify({ status: 'Passed', version: manifest.version, platforms: Object.keys(manifest.platforms), signatures: true, trustedComments: true, checksums: true, tamperingRejected: true }));
