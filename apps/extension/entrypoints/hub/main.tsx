import '../../src/styles/theme';
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowRight, Check, Copy, Store, BookOpen } from 'lucide-react';
import { marketURL } from '../../src/lib/catalog';
import './style.css';

function Snippet({ text, code = false }: { text: string; code?: boolean }) {
  const [state, set] = useState('复制');
  return (
    <div className={'snippet' + (code ? ' code' : '')}>
      <pre>{text}</pre>
      <button
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(text);
            set('已复制');
          } catch {
            set('请手动复制');
          }
          setTimeout(() => set('复制'), 2500);
        }}
      >
        {state === '已复制' ? <Check size={14} /> : <Copy size={14} />}
        {state}
      </button>
    </div>
  );
}
const setup = 'curl -fsSL https://capx.iamwilllee.com/install.sh | bash -s -- --id ' + chrome.runtime.id;
function Guide() {
  return (
    <main className="guide">
      <h1>使用说明</h1>
      <p>第一次使用？先试一款配方，再让自己的 Agent 改细节。</p>
      <section>
        <h2>先试用一款配方</h2>
        <p>
          从<a href={marketURL}>配方市场</a>点「去网站试用」。在打开的网站上，10 分钟内点工具栏里的
          Capx。首次使用点「启用本站」并允许访问，接着点「预览效果」。
        </p>
        <p>
          预览时关闭工作台会还原。点「安装并启用」后，配方会用于这个域名。用「查看原站」临时对比，在「配方」里点名称切换，点 ⋯ 停用、导出或改造。要撤销上次操作，请到「设置」里回滚。
        </p>
      </section>
      <section>
        <h2>用本地 Agent 改配方</h2>
        <p>用 Codex 或 Claude Code 描述需求，Capx 负责在浏览器里预览。MCP 是两者之间的本机连接。</p>
        <details>
          <summary>只生成配方文件（可选）</summary>
          <p>在终端运行以下命令，为 Codex 安装配方说明、示例和校验工具。需要 Node.js 和 npm。安装后打开新对话。</p>
          <Snippet code text="npx --yes skills add iamwilllee/capx --skill capx --agent codex --global --yes" />
          <p>生成配方文件不需要连接浏览器。要直接预览，使用下方的一键配置即可，包含 Skill。</p>
        </details>
        <details>
          <summary>首次配置本机连接 · 已配置可跳过</summary>
          <p>
            在终端运行。需要 macOS、Google Chrome 和 Node 22.18+。自动为检测到的 Codex CLI 和 Claude Code 安装 Skill、注册 MCP，并绑定当前扩展。
          </p>
          <Snippet code text={setup} />
          <p>
            打开新对话。在目标网站打开「设置」并点击「连接我的 Agent」后，可运行以下命令检查连接。更换扩展 ID 后，请重新复制上面的命令。
          </p>
          <Snippet code text="capx doctor" />
        </details>
        <ol>
          <li>
            <h3>在要改的网站上连接</h3>
            <p>
              打开目标网页，点 Capx → 启用本站 → 设置 → 连接我的 Agent，允许本机通信。看到「Agent
              已连接」后，保持网页打开。只连接当前标签，刷新、关闭或 30 分钟后需要重连。
            </p>
          </li>
          <li>
            <h3>复制这段话，发到 Codex 对话里</h3>
            <p>以 X 为例，先在 X 启用一款配方。打开新的 Codex 对话，粘贴并发送下方指令，保留已连接的网页。</p>
            <Snippet text="请用 capx MCP 确认当前连接的是 x.com，读取正在使用的配方，保留其他设置。把帖子正文调到 18px、行高 165%，隐藏热门趋势。先预览给我看，不要保存。" />
            <p>只想改某一处？点「选择页面元素」，点中目标后选「交给 Agent」，再把下面这句话发给它。</p>
            <Snippet text="请用 capx MCP 检查我刚选中的元素，只把这个元素的字号加大 2px，保留其余配方设置，先给我预览。" />
          </li>
          <li>
            <h3>看网页效果，确认后再保存</h3>
            <p>不满意就继续说要改哪里。满意后发送下面的指令，再打开目标网页的 Capx，点「确认保存并启用」。</p>
            <Snippet text="请用 capx MCP 对当前预览发起保存请求，等我在插件里确认。" />
          </li>
        </ol>
        <p className="note">
          只连接你信任的本机程序。连接后可读取站点域名、布局、样式、所选元素路径和配方。页面图片需要逐次确认，分享前请检查私信和账号信息。
        </p>
      </section>
      <section>
        <h2>常见问题</h2>
        <details>
          <summary>刷新后去哪找 Agent 草稿？</summary>
          <p>
            每个域名只保留最近一次成功的 MCP 预览。刷新或撤销会结束页面效果，草稿仍留在本机。打开
            Capx，点「继续预览 → 预览效果」，确认启用后会清除对应草稿。也可以直接删除草稿。
          </p>
          <Snippet text="请用 capx MCP 读取当前站点 get_preset 的 draft，基于草稿继续调整并预览。如果没有草稿，请先告诉我。" />
        </details>
        <details>
          <summary>怎么恢复配方旧版？</summary>
          <p>
            点「设置」，展开「版本历史」，选择「预览旧版 → 预览效果 →
            替换并启用」。每个配方最多保留 10 个不同的旧版，恢复前的版本也会留下。组件清单不会回退。
          </p>
        </details>
        <details>
          <summary>连接失败或 Codex 找不到 capx</summary>
          <p>
            先在终端运行 codex mcp get capx 检查配置。找不到服务时按上方步骤配置，再新建 Codex
            对话。提示本机接口不可用时重新加载 Capx
            并刷新网页。提示找不到本机服务时，在项目根目录执行下面的命令，再连接。
          </p>
          <Snippet code text={'node apps/mcp/install.mjs ' + chrome.runtime.id} />
        </details>
        <details>
          <summary>没有配置 MCP，也能请 Agent 修改吗？</summary>
          <p>
            可以。在「配方 → ⋯ → 导出」保存 JSON，交给 Agent
            修改，要求保留原有格式和域名。回到目标网站，在「配方 → ＋ →
            从文件导入」选择新文件，预览后再安装。同一 ID 会替换旧版本。
          </p>
        </details>
        <details>
          <summary>怎么分享配方或管理组件数据？</summary>
          <p>
            导出配方文件发给朋友即可。也可以通过官网投稿，提交前请检查公开内容。启用带组件的 X
            配方后，到「配方 → 管理本机内容」操作。名单和链接不会随配方导出，但显示在网页上的内容可被网站读取。
          </p>
        </details>
      </section>
      <a className="back" href={marketURL}>
        去配方市场 <ArrowRight size={16} />
      </a>
    </main>
  );
}
createRoot(document.getElementById('root')!).render(
  <>
    <header>
      <nav>
        <b><img src="/icon/32.png" width="26" height="26" alt="" /> Capx</b>
        <a href={marketURL}><Store size={17} />配方市场</a>
        <a href="https://capx.iamwilllee.com/guide"><BookOpen size={17} />在线指南</a>
      </nav>
    </header>
    <Guide />
  </>,
);
