// 把内置的 X 配方写入本地 D1，方便开发时浏览市场。只操作本地数据库（--local），不会访问云端。
// 用法：pnpm market:seed
import { execFileSync } from 'node:child_process'
import { BUILTIN_RECIPES } from '@capx/recipe-core'

const q = (v) => `'${String(v).replaceAll("'", "''")}'`
const now = Date.now()
for (const r of BUILTIN_RECIPES) {
  const sql = `INSERT INTO market_recipe (id,name,description,author,version,hosts,body,status,installs,created_at,updated_at)
VALUES (${q(r.id)},${q(r.name)},${q(r.description ?? '')},${q(r.author ?? '')},${q(r.version ?? '')},${q(JSON.stringify(r.hosts))},${q(JSON.stringify(r))},'published',0,${now},${now})
ON CONFLICT(id) DO UPDATE SET name=excluded.name, description=excluded.description, hosts=excluded.hosts, body=excluded.body, updated_at=excluded.updated_at;`
  execFileSync('pnpm', ['exec', 'wrangler', 'd1', 'execute', 'DB', '--local', '--command', sql], {
    stdio: 'inherit',
  })
}
console.log(`Seeded ${BUILTIN_RECIPES.length} recipe(s) into the local database.`)
