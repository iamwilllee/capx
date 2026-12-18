// Stage only the shared Aster controls under the extension's dependency tree.
// The storefront owns its own lockfile and is not installed in release CI.
import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';

const controls = ['button', 'checkbox', 'dropdown-menu', 'input', 'switch', 'tabs', 'textarea'];
const files = [
  ...controls.flatMap((name) => ['ui', 'flatpack'].map((dir) => `components/${dir}/${name}.tsx`)),
  // The storefront dialog wrapper requires its website translation provider.
  'components/flatpack/dialog.tsx',
  'components/ui/select.tsx',
  'lib/use-hydrated.ts',
];
for (const file of files) {
  const target = join(import.meta.dirname, '.aster', file);
  mkdirSync(dirname(target), { recursive: true });
  copyFileSync(join(import.meta.dirname, '../market/src', file), target);
}

// The storefront still pins an older SelectValue without the v0.2.1 styling slot.
copyFileSync(
  join(import.meta.dirname, 'src/styles/aster/select.tsx'),
  join(import.meta.dirname, '.aster/components/flatpack/select.tsx'),
);
