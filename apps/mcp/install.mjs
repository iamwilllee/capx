import { extensionId, installHost } from './host.mjs';
import { join } from 'node:path';

installHost(process.argv[2] ?? extensionId(join(import.meta.dirname, '../extension/.output/chrome-mv3')));
