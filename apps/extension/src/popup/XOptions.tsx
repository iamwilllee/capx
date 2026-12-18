import { Button, buttonProps } from '@/components/ui/button';
import { useState } from 'react';
import { updateState, type RecipeState } from '../lib/recipe';
import { webLink } from '../lib/xProfile';
import { parseCollection } from '../lib/collection';
import { Row } from './ui';
export function SidebarTools({
  state,
  sources,
  flash,
}: {
  state: RecipeState;
  sources: string[];
  flash: (msg: string, warn?: boolean) => void;
}) {
  const hasTopics = sources.includes('topics'),
    hasLinks = sources.includes('quick-links');
  const { topics = [], shortcuts = [], collection = [] } = state;
  const [pending, setPending] = useState<RecipeState['collection']>();
  async function readCollection(file: File) {
    setPending(undefined);
    try {
      if (file.size > 512 * 1024) throw Error('文件不能超过 512 KB');
      setPending(parseCollection(JSON.parse(await file.text())));
    } catch (e) {
      flash(e instanceof SyntaxError ? '请检查 JSON 格式' : (e as Error).message, true);
    }
  }
  async function saveCollection(rows: NonNullable<RecipeState['collection']>) {
    try {
      await updateState('x', { collection: rows });
      setPending(undefined);
      flash(rows.length ? '清单已导入' : '清单已移除');
    } catch {
      flash('清单保存失败', true);
    }
  }
  return (
    <>
      {sources.includes('collection') && (
        <>
          {' '}
          <h3>本地清单 · {collection.length} 项</h3>
          <p className="rule-hint">
            导入后，使用清单的配方会在 X 展示标题、链接和简介，网页脚本可读取。请勿导入私密内容。
          </p>
          <details>
            <summary>JSON 示例</summary>
            <code style={{ overflowWrap: 'anywhere' }}>
              {'[{"title":"示例","url":"https://example.com","description":"可选简介"}]'}
            </code>
          </details>
          <div className="preset-actions">
            <label className="file-link" {...buttonProps({ variant: 'secondary', size: 'sm' })}>
              选择 JSON
              <input
                type="file"
                aria-label="导入本地清单"
                accept=".json,application/json"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) void readCollection(file);
                }}
              />
            </label>
            {!!collection.length && !pending && (
              <Button size="sm" variant="secondary"
                onClick={() => {
                  if (confirm('确认移除本机清单？')) void saveCollection([]);
                }}
              >
                移除清单
              </Button>
            )}
          </div>
          {pending?.[0] && (
            <>
              <p>
                共 {pending.length} 项 · 首项 {pending[0].title}（{new URL(pending[0].url).hostname}）
              </p>
              <div className="preset-actions">
                <Button size="sm" variant="secondary" onClick={() => setPending(undefined)}>
                  取消
                </Button>
                <Button size="sm" onClick={() => saveCollection(pending)}>
                  {collection.length ? '替换原清单' : '确认导入清单'}
                </Button>
              </div>
            </>
          )}
        </>
      )}
      {(hasTopics || hasLinks) && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const data = new FormData(form);
            const title = String(data.get('title')).trim();
            const raw = String(data.get('url') ?? '').trim();
            if (!title) return;
            if (raw) {
              const url = webLink(raw);
              if (!url) return flash('请输入完整的 HTTP 或 HTTPS 链接', true);
              void updateState('x', { shortcuts: [...shortcuts, { title, url }] });
            } else void updateState('x', { topics: [...new Set([...topics, title])] });
            form.reset();
          }}
        >
          <h3>{hasTopics && hasLinks ? '关注话题与快捷链接' : hasLinks ? '快捷链接' : '关注话题'}</h3>
          <p className="rule-hint">显示在 X 页面，页面脚本可读取。请勿添加私密链接。</p>
          <input className="text-input" name="title" maxLength={60} placeholder="话题或链接名称" required />
          <div className="x-add">
            {hasLinks && (
              <input
                required={!hasTopics}
                className="text-input x-input"
                name="url"
                type="url"
                placeholder={hasTopics ? '网址留空时添加为 X 搜索话题' : 'https://'}
              />
            )}
            <Button type="submit" size="sm">添加</Button>
          </div>
          {hasTopics &&
            topics.map((t) => (
              <Row key={t} label={'# ' + t}>
                <Button size="sm" variant="secondary"
                  type="button"
                  onClick={() => updateState('x', { topics: topics.filter((x) => x !== t) })}
                >
                  移除
                </Button>
              </Row>
            ))}
          {hasLinks &&
            shortcuts.map((s, i) => (
              <Row key={i} label={s.title}>
                <Button size="sm" variant="secondary"
                  type="button"
                  onClick={() => updateState('x', { shortcuts: shortcuts.filter((_, j) => j !== i) })}
                >
                  移除
                </Button>
              </Row>
            ))}
        </form>
      )}
    </>
  );
}
