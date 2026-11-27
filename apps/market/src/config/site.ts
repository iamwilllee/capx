export const site = {
  name: 'Capx Market',
  description: {
    en: 'Share and install site recipes for the Capx browser extension: hide ads, keep your own lists, focus on what you follow.',
    zh: '为 Capx 浏览器扩展分享和安装站点配方：隐藏广告、保留自己的名单、只看关注的内容。',
  },
  version: '0.1.0',
} as const

export const plans = {
  free: { name: 'Free', projectLimit: 3 },
  pro: { name: 'Pro', projectLimit: 50 },
} as const
