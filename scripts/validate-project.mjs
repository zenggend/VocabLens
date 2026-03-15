import { readdirSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';

const root = process.cwd();
const manifestPath = resolve(root, 'manifest.json');
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));

const requiredPaths = [
  manifest.background?.service_worker,
  manifest.action?.default_popup,
  manifest.options_page,
  ...(manifest.content_scripts?.flatMap((entry) => [...(entry.js || []), ...(entry.css || [])]) || [])
].filter(Boolean);

for (const relativePath of requiredPaths) {
  const absolutePath = resolve(root, relativePath);
  try {
    statSync(absolutePath);
  } catch {
    throw new Error(`Missing manifest asset: ${relativePath}`);
  }
}

function collectFiles(directory, extension, results = []) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const absolutePath = resolve(directory, entry.name);
    if (entry.isDirectory()) {
      collectFiles(absolutePath, extension, results);
      continue;
    }

    if (absolutePath.endsWith(extension)) {
      results.push(absolutePath);
    }
  }

  return results;
}

const jsFiles = [
  ...collectFiles(resolve(root, 'src'), '.js'),
  ...collectFiles(resolve(root, 'scripts'), '.mjs'),
  ...collectFiles(resolve(root, 'test'), '.js')
];

for (const file of jsFiles) {
  try {
    statSync(file);
  } catch (error) {
    throw new Error(`Missing script asset: ${file}\n${error?.stack || error}`);
  }
}

console.log(`Validated ${requiredPaths.length} manifest assets and discovered ${jsFiles.length} scripts.`);
