// Only extension documents use Catalog. Never change the host website's theme.
const root = document.documentElement;
root.dataset.fpTheme = 'catalog';
const dark = matchMedia('(prefers-color-scheme: dark)');
function syncTheme() {
  root.dataset.theme = dark.matches ? 'dark' : 'light';
}
syncTheme();
dark.addEventListener('change', syncTheme);
