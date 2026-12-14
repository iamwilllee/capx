// Resolve one explicit parent locally. Published .capx.json files stand alone.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { derivePreset } from './preset.mts';
export { derivePreset as derive };

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const read = path => JSON.parse(readFileSync(path, 'utf8'));
  console.log(JSON.stringify(derivePreset(read(process.argv[2]), read(process.argv[3])), null, 2));
}
