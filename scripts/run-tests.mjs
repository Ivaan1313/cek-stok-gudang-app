import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const testFiles = fs
  .readdirSync(__dirname)
  .filter((name) => name.startsWith('test-') && name.endsWith('.mjs'))
  .sort();

for (const file of testFiles) {
  console.log(`=== scripts/${file} ===`);
  execFileSync(process.execPath, [path.join(__dirname, file)], {
    stdio: 'inherit',
  });
}

console.log(`\nTotal ${testFiles.length} suite pengujian selesai dan lolos.`);
