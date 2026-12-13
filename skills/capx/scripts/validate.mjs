import {readFileSync} from 'node:fs';
import {parsePreset} from './preset.mts';

if (!process.argv[2]) throw Error('Usage: node validate.mjs file.capx.json ...');
for (const path of process.argv.slice(2)) {
  try {
    const data=readFileSync(path);
    if(data.length>100000) throw Error('文件超过 100000 字节');
    const p=parsePreset(JSON.parse(data.toString('utf8')));
    console.log(path, p.id, p.version, p.layout.feedWidth+'px', 'OK');
  } catch(error) {
    console.error(path, error.message);
    process.exitCode=1;
  }
}
