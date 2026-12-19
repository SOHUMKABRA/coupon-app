#!/usr/bin/env node
/**
 * Writes ../catalog/catalog.json (repo root): the live catalog the app downloads.
 *
 * Workflow for adding a merchant/bank/offer WITHOUT rebuilding the app:
 *   1. Edit the files in src/core/catalog/data/ (or edit catalog/catalog.json directly on GitHub).
 *   2. Run `node scripts/export-catalog.js` (bumps the version automatically).
 *   3. Commit + push. Phones pick it up on their next daily check.
 */
const fs = require('fs');
const path = require('path');

const dataDir = path.join(__dirname, '..', 'src', 'core', 'catalog', 'data');
const outDir = path.join(__dirname, '..', '..', 'catalog');
const outFile = path.join(outDir, 'catalog.json');

const read = (f) => JSON.parse(fs.readFileSync(path.join(dataDir, f), 'utf8'));

// Version: date plus a counter, so several publishes on one day stay distinct.
const today = new Date().toISOString().slice(0, 10);
let serial = 1;
if (fs.existsSync(outFile)) {
  const prev = JSON.parse(fs.readFileSync(outFile, 'utf8')).version ?? '';
  const m = prev.match(/^(\d{4}-\d{2}-\d{2})\.(\d+)$/);
  if (m && m[1] === today) serial = Number(m[2]) + 1;
}

const catalog = {
  version: `${today}.${serial}`,
  merchants: read('merchants.json'),
  categories: read('categories.json'),
  banks: read('banks.json'),
  // Real public card offers go here (the demo ones stay bundled-only).
  cardOffers: [],
};

fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(outFile, JSON.stringify(catalog, null, 1) + '\n');
console.log(`Wrote ${path.relative(process.cwd(), outFile)} (version ${catalog.version}, ${catalog.merchants.length} merchants)`);
