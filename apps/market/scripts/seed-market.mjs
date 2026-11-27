// 把内置的 X 配方写入 D1。默认只写本地数据库；加 --remote 才写入线上库（需要你已授权该目标）。
// 用法：pnpm market:seed [--remote]
import { execFileSync } from 'node:child_process'
import { BUILTIN_RECIPES } from '@capx/recipe-core'

const remote = process.argv.includes('--remote')
const q = (v) => `'${String(v).replaceAll("'", "''")}'`
const now = Date.now()
for (const r of BUILTIN_RECIPES) {
  const sql = `INSERT INTO market_recipe (id,name,description,author,version,hosts,body,status,installs,created_at,updated_at)
VALUES (${q(r.id)},${q(r.name)},${q(r.description ?? '')},${q(r.author ?? '')},${q(r.version ?? '')},${q(JSON.stringify(r.hosts))},${q(JSON.stringify(r))},'published',0,${now},${now})
ON CONFLICT(id) DO UPDATE SET name=excluded.name, description=excluded.description, hosts=excluded.hosts, body=excluded.body, updated_at=excluded.updated_at;`
  execFileSync('pnpm', ['exec', 'wrangler', 'd1', 'execute', 'DB', remote ? '--remote' : '--local', '--command', sql], {
    stdio: 'inherit',
  })
}
console.log(`Seeded ${BUILTIN_RECIPES.length} recipe(s) into the ${remote ? 'REMOTE' : 'local'} database.`)
