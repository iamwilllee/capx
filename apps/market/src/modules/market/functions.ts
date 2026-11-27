import { createServerFn } from '@tanstack/react-start'
import { setResponseHeader } from '@tanstack/react-start/server'
import { z } from 'zod'

// 公开浏览页走服务端函数（SSR，可被搜索引擎收录）；写入与管理走 /api。
export const getMarketList = createServerFn({ method: 'GET' })
  .validator(z.object({ q: z.string().max(80).default('') }))
  .handler(async ({ data }) => {
    setResponseHeader('Cache-Control', 'public, max-age=60')
    const { listPublished } = await import('./market.server')
    return listPublished(data.q)
  })

export const getMarketDetail = createServerFn({ method: 'GET' })
  .validator(z.object({ id: z.string().max(40) }))
  .handler(async ({ data }) => {
    setResponseHeader('Cache-Control', 'public, max-age=60')
    const { getPublished } = await import('./market.server')
    try {
      return await getPublished(data.id)
    } catch {
      return null
    }
  })
