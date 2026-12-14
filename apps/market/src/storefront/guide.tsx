import { ArrowRight, Download, Eye, History, Laptop, Share2 } from 'lucide-react'
import { buttonProps } from '@/components/ui/button'
import { StaticButton } from '@/components/ui/static-controls'

export function Guide({ zh, market }: { zh: boolean; market: string }) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const chapters = [
    {
      id: 'install',
      icon: Download,
      title: t('安装 Chrome 插件', 'Install the Chrome extension'),
      body: (
        <>
          <ol>
            <li>
              {t(
                '下载 ZIP，解压到一个固定文件夹。加载后请保留这个文件夹。',
                'Download the ZIP and unzip it into a permanent folder. Keep the folder after installation.',
              )}
            </li>
            <li>
              {t('在 Chrome 地址栏打开 ', 'In the Chrome address bar, open ')}
              <code>chrome://extensions</code>
              {t('，打开右上角的「开发者模式」。', ' and turn on Developer mode.')}
            </li>
            <li>
              {t(
                '点「加载已解压的扩展程序」，选择包含 manifest.json 的文件夹。再从拼图菜单把 Capx 固定到工具栏。',
                'Click Load unpacked and select the folder containing manifest.json. Pin Capx from the Extensions menu.',
              )}
            </li>
          </ol>
          <a
            {...buttonProps({ size: 'default' })}
            href="https://github.com/iamwilllee/capx/releases/latest/download/capx-chrome.zip"
          >
            <Download />
            {t('下载插件 ZIP', 'Download ZIP')}
          </a>
        </>
      ),
    },
    {
      id: 'try',
      icon: Eye,
      title: t('试用第一款配方', 'Try your first recipe'),
      body: (
        <>
          <p>
            {t(
              '配方是一组只对指定网站生效的布局和样式设置。可以先试试 GitHub 文档阅读配方。',
              'A recipe changes the layout and styling of one site. Try the GitHub document reader first.',
            )}
          </p>
          <ol>
            <li>
              {t(
                '在市场打开配方详情，点「去网站试用」。如果刚装好插件，先刷新详情页。',
                'Open a recipe and choose the trial button. Reload the recipe page if you just installed Capx.',
              )}
            </li>
            <li>
              {t(
                '切到目标网站后，10 分钟内点工具栏里的 Capx。首次使用点「启用本站」，允许访问该域名。',
                'On the target site, open Capx within 10 minutes. Choose 启用本站 and grant access to that domain.',
              )}
            </li>
            <li>
              {t(
                '点「预览效果」。关闭弹窗会撤销预览。满意后点「安装并启用」，同一域名的其他页面也会应用配方。',
                'Choose 预览效果 to preview. Close the popup to discard the preview, or choose 安装并启用 to apply it across the domain.',
              )}
            </li>
          </ol>
          <a {...buttonProps({ variant: 'outline' })} href={market + '/github-focus'}>
            {t('试试 GitHub 配方', 'Try the GitHub recipe')}
            <ArrowRight />
          </a>
          <p>
            {t(
              '已经在目标网站？直接点「本站推荐配方」。网络不可用时仍可试用内置配方。',
              'Already on the site? Open 本站推荐配方 in Capx. Built-in recipes also work offline.',
            )}
          </p>
        </>
      ),
    },
    {
      id: 'restore',
      icon: History,
      title: t('对比、停用与恢复', 'Compare, disable and restore'),
      body: (
        <>
          <p>
            {t(
              '点「查看原站」临时对比，关闭弹窗即返回当前设计。要持续使用原站，打开「切换配方」，点当前配方旁的「停用」。',
              'Choose 查看原站 to compare. Closing the popup restores your design. To stay on the original layout, open 切换配方 and select 停用.',
            )}
          </p>
          <p>
            {t(
              '想保留原版再做一份？启用配方后打开「切换配方 → 基于当前配方改造」，修改名称、宽度或字号，也可以移除组件。点「生成新配方」再预览安装。新配方独立保存，以后更新原版不会改变它。',
              'To make a variation, enable the recipe and open 切换配方 → 基于当前配方改造. Choose a name, change the width or text size, or remove panels. Select 生成新配方, then preview and install. Your copy stays independent of future updates.',
            )}
          </p>
          <p>
            {t(
              '新版需要你确认「替换并启用」。想换回来，在「切换配方 → 版本历史」预览并恢复旧版。每款配方最多保留 10 个旧版。误删时可用「回滚上次操作」。',
              'Confirm 替换并启用 to update. In 切换配方 → 版本历史, preview and restore up to 10 previous versions per recipe. Use 回滚上次操作 to undo an accidental deletion.',
            )}
          </p>
        </>
      ),
    },
    {
      id: 'agent',
      icon: Laptop,
      title: t('连接本机 Agent（可选）', 'Connect a local agent (optional)'),
      body: (
        <>
          <p>
            {t(
              '需要 macOS、Google Chrome、Node.js 22.18+ 和 Codex CLI 或 Claude Code。安装器会配置 Skill 和 MCP。',
              'Requires macOS, Google Chrome, Node.js 22.18+ and Codex CLI or Claude Code. The installer sets up the Skill and MCP.',
            )}
          </p>
          <p>
            <strong>{t('已装 ZIP 版？', 'Already installed the ZIP?')}</strong>{' '}
            {t(
              '在插件「使用说明 → 首次配置本机连接」复制带当前扩展 ID 的命令。只有首次安装才用下面这条命令，然后按终端提示加载插件。',
              'Copy the command with your extension ID from 使用说明 → 首次配置本机连接 in Capx. For a fresh install only, run the command below and follow the terminal instructions.',
            )}
          </p>
          <div className="guide-command">
            <code id="agent-command">curl -fsSL https://capx.iamwilllee.com/install.sh | bash</code>
            <StaticButton data-copy-command="" size="sm" variant="outline" aria-live="polite">
              {t('复制', 'Copy')}
            </StaticButton>
          </div>
          <p>
            {t(
              '在目标网站启用 Capx，点「连接我的 Agent」。保持标签页打开，在新的 Agent 对话里发送下面这段话。',
              'Enable Capx on the target site and click 连接我的 Agent. Keep the tab open and start a new agent chat with this prompt.',
            )}
          </p>
          <blockquote>
            {t(
              '请用 Capx MCP 读取当前配方，把正文字号调到 18px，保留其他设置。只预览，先别保存。',
              'Use Capx MCP to read my active recipe. Set body text to 18px, keep all other settings and preview without saving.',
            )}
          </blockquote>
          <p>
            {t(
              '满意后让 Agent 请求保存，在插件点「确认保存并启用」。分享页面图片前请检查隐私。刷新、关闭或连接超过 30 分钟后需要重连。连接失败可运行 ',
              'Ask the agent to request a save, then confirm in Capx with 确认保存并启用. Check images for private information before sharing. Reconnect after a reload, tab closure or 30 minutes. To diagnose connection issues, run ',
            )}
            <code>capx doctor</code>
            {t('。', '.')}
          </p>
        </>
      ),
    },
    {
      id: 'share',
      icon: Share2,
      title: t('导入与分享', 'Import and share'),
      body: (
        <>
          <p>
            {t(
              '在「切换配方」里导出 JSON。接收者在匹配的网站点「切换配方 → 从文件导入」，预览后再安装。名单和私人链接留在本机。',
              'Export JSON from 切换配方. On the matching site, use 切换配方 → 从文件导入 and preview before installing. Personal lists and links stay local.',
            )}
          </p>
          <p>
            {t(
              '官网收藏仅保存在当前浏览器。投稿需要 GitHub 账号，提交的 Issue 对外公开，请先检查域名、作者和配方内容。',
              'Favorites stay in this browser. Submissions require a GitHub account and create public issues. Review the domain, author and recipe before posting.',
            )}
          </p>
          <a {...buttonProps({ variant: 'outline' })} href={market + '/submit'}>
            {t('提交配方', 'Submit a recipe')}
            <ArrowRight />
          </a>
        </>
      ),
    },
  ]
  return (
    <div className="manual">
      <div className="manual-intro">
        <h1>
          {t('使用说明', 'User guide')}
          <span>.</span>
        </h1>
        <p>
          {t(
            '只想换个布局？完成前两步就能看到效果，无需账号或 Agent。',
            'Just want a new layout? Follow the first two steps. No account or agent required.',
          )}
        </p>
      </div>
      <nav aria-label={t('章节', 'Chapters')}>
        {chapters.map(({ id, title }, i) => (
          <a href={'#' + id} key={id}>
            <span>0{i + 1}</span>
            {title}
          </a>
        ))}
      </nav>
      <div>
        {chapters.map(({ id, title, icon: Icon, body }) => (
          <section key={id} id={id}>
            <h2>
              <Icon aria-hidden="true" />
              {title}
            </h2>
            {body}
          </section>
        ))}
      </div>
    </div>
  )
}
