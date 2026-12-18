import { useState } from 'react';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { ArrowUp, ArrowDown, X } from 'lucide-react';
import {
  shortcuts,
  type PulseWidget,
  widgetSource,
  type Panel,
  type Widget,
  type Preset,
} from '../lib/recipe';

export const names = {
  creators: '博主画廊',
  inspiration: '灵感收藏',
  rediscover: '随机回顾',
  favorites: '常看博主',
  topics: '关注话题',
  'quick-links': '快捷链接',
  collection: '本地清单',
  pulse: 'Pulse 任务与对话',
};
type Source = keyof typeof names;
const places = { left: '左侧', sidebar: 'X 侧栏', right: '右侧' };
const pulse: Widget = { type: 'pulse', position: 'right' };
function make(source: Source, position: Widget['position']): Widget {
  if (source === 'pulse') return pulse;
  const gallery = ['creators', 'inspiration', 'rediscover'].includes(source);
  return {
    type: gallery ? 'gallery' : 'list',
    position,
    source,
    title: names[source],
    limit: 5,
    sort: source === 'creators' ? 'followers' : source === 'rediscover' ? 'random' : 'default',
    search: true,
  };
}

export function Choice({
  label,
  value,
  choices,
  change,
  disabled,
}: {
  label: string;
  value?: string;
  choices: Record<string, string>;
  change: (v: string) => void;
  disabled?: string;
}) {
  return (
    <Select
      value={value ?? null}
      onValueChange={(v) => {
        if (v) change(v);
      }}
    >
      <SelectTrigger size="sm" aria-label={label}>
        <SelectValue>{value ? choices[value] : '＋ 添加组件'}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        {Object.entries(choices).map(([k, text]) => (
          <SelectItem key={k} value={k} disabled={k === disabled}>
            {text}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function PulseOptions({
  item,
  change,
  github = false,
}: {
  item: PulseWidget;
  change: (w: PulseWidget) => void;
  github?: boolean;
}) {
  const selected = item.actions ?? (github ? ['analyze'] : []);
  const labels = { analyze: '分析', summary: '总结', translate: '翻译', study: '学习笔记' };
  return (
    <>
      <Checkbox
        label="引用页面内容"
        checked={item.context ?? github}
        onCheckedChange={(context) => change({ ...item, context })}
      />
      <Checkbox
        label="关联本机项目"
        checked={item.project ?? github}
        onCheckedChange={(project) => change({ ...item, project })}
      />
      <p className="rule-hint">快捷指令只生成草稿。开启引用后会附上选中文字或页面片段。</p>
      <div className="pulse-options">
        {shortcuts.map((action) => (
          <Checkbox
            key={action}
            label={labels[action]}
            checked={selected.includes(action)}
            onCheckedChange={(on) =>
              change({ ...item, actions: on ? [...selected, action] : selected.filter((a) => a !== action) })
            }
          />
        ))}
      </div>
    </>
  );
}
export function WebPulseEditor({
  items,
  change,
  host,
}: {
  items: Widget[];
  change: (items: Widget[]) => void;
  host: string;
}) {
  const item = items.find((w) => w.type === 'pulse');
  return (
    <div className="widget-block">
      <Checkbox
        label="Pulse 任务与对话"
        checked={!!item}
        onCheckedChange={(on) => change(on ? [pulse] : [])}
      />
      {item && <PulseOptions item={item} github={host === 'github.com'} change={(next) => change([next])} />}
    </div>
  );
}

export function WidgetEditor({ items, change }: { items: Widget[]; change: (items: Widget[]) => void }) {
  const hasChat = items.some((w) => w.type === 'pulse');
  const positions = Object.keys(places) as Widget['position'][];
  const [last, setLast] = useState<Widget[]>();
  function apply(next: Widget[]) {
    setLast(items);
    change([...next].sort((a, b) => positions.indexOf(a.position) - positions.indexOf(b.position)));
  }
  const combo: Widget[] = [
    items.find((w) => w.position === 'left' && widgetSource(w) === 'creators') ?? make('creators', 'left'),
    ...items.filter((w) => w.position === 'sidebar'),
    pulse,
  ];
  const replace = (index: number, value: Widget) => apply(items.map((w, i) => (i === index ? value : w)));
  function move(from: number, to: number) {
    const next = items.slice();
    [next[to], next[from]] = [next[from]!, next[to]!];
    apply(next);
  }
  return (
    <div className="widget-editor">
      <div className="widget-row">
        <strong>组件布局</strong>
        <small>{items.length} / 6</small>
      </div>
      <div className="widget-row">
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={combo.length > 6 || JSON.stringify(combo) === JSON.stringify(items)}
          onClick={() => apply(combo)}
        >
          左博主画廊 · 右 Pulse
        </Button>
        {last && (
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => {
              change(last);
              setLast(undefined);
            }}
          >
            撤销
          </Button>
        )}
      </div>
      {positions.map((position) => {
        const group = items.map((w, i) => (w.position === position ? i : -1)).filter((i) => i >= 0);
        const locked = position === 'right' && hasChat;
        const options = Object.fromEntries(
          Object.entries(names).filter(([k]) => k !== 'pulse' || (position === 'right' && !group.length)),
        );
        return (
          <section className="widget-slot" aria-label={places[position]} key={position}>
            <div className="widget-row">
              <strong>{places[position]}</strong>
              {!locked && items.length < 6 && (
                <Choice
                  label={places[position] + '添加组件'}
                  choices={options}
                  change={(v) => apply([...items, make(v as Source, position)])}
                />
              )}
            </div>
            {group.map((i, order) => {
              const item = items[i]!;
              const source = widgetSource(item);
              const title = 'source' in item ? item.title : names[source];
              const update = (patch: Partial<Panel>) => {
                if ('source' in item) replace(i, { ...item, ...patch });
              };
              return (
                <div key={i} className="widget-block">
                  <div className="widget-row">
                    <b>{names[source]}</b>
                    {group.length > 1 && (
                      <Button
                        type="button"
                        size="icon-sm"
                        variant="ghost"
                        aria-label={'上移' + title}
                        disabled={!order}
                        onClick={() => move(i, group[order - 1]!)}
                      >
                        <ArrowUp size={14} />
                      </Button>
                    )}
                    {group.length > 1 && (
                      <Button
                        type="button"
                        size="icon-sm"
                        variant="ghost"
                        aria-label={'下移' + title}
                        disabled={order === group.length - 1}
                        onClick={() => move(i, group[order + 1]!)}
                      >
                        <ArrowDown size={14} />
                      </Button>
                    )}
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      aria-label={'移除' + title}
                      onClick={() => apply(items.filter((_, j) => i !== j))}
                    >
                      <X size={14} />
                    </Button>
                  </div>
                  {item.type === 'pulse' ? (
                    <PulseOptions item={item} change={(next) => replace(i, next)} />
                  ) : (
                    <>
                      <label>
                        位置
                        <Choice
                          label="位置"
                          choices={places}
                          disabled={hasChat ? 'right' : undefined}
                          value={item.position}
                          change={(v) => replace(i, { ...item, position: v as Widget['position'] })}
                        />
                      </label>
                      {'source' in item && (
                        <details>
                          <summary>
                            {item.title} · {item.limit} 项
                          </summary>
                          <label>
                            标题
                            <Input
                              size="sm"
                              maxLength={24}
                              required
                              value={item.title}
                              onChange={(e) =>
                                change(
                                  items.map((w, j) => (i === j ? { ...item, title: e.target.value } : w)),
                                )
                              }
                            />
                          </label>
                          <label>
                            展示
                            <Choice
                              label="展示"
                              choices={{ gallery: '画廊', list: '列表' }}
                              value={item.type}
                              change={(v) => update({ type: v as Panel['type'] })}
                            />
                          </label>
                          <label>
                            每页数量
                            <Choice
                              label="每页数量"
                              value={String(item.limit)}
                              choices={Object.fromEntries(
                                Array.from({ length: 12 }, (_, k) => [k + 1, String(k + 1)]),
                              )}
                              change={(v) => update({ limit: Number(v) })}
                            />
                          </label>
                          <label>
                            排序
                            <Choice
                              label="排序"
                              value={item.sort}
                              choices={{
                                default: '默认',
                                alphabetical: '名称',
                                random: '随机',
                                ...(source === 'creators' ? { followers: '粉丝数' } : {}),
                              }}
                              change={(v) => update({ sort: v as Panel['sort'] })}
                            />
                          </label>
                          <Checkbox
                            label="显示搜索"
                            checked={!!item.search}
                            onCheckedChange={(search) => update({ search })}
                          />
                        </details>
                      )}
                    </>
                  )}
                </div>
              );
            })}
          </section>
        );
      })}
    </div>
  );
}

type Elements = NonNullable<Preset['elements']>;
type Insert = NonNullable<Elements[number]['insert']>;
const inlineNames = { clock: '本地时间', progress: '阅读进度', outline: '本页目录' };

export function InlineEditor({ items, change }: { items: Elements; change: (items: Elements) => void }) {
  const feed = items.find((r) => r.target === 'feed');
  const insert = feed?.insert;
  function update(value?: Insert) {
    const next = items.filter((r) => r.target !== 'feed');
    if (value || feed?.style)
      next.push({
        target: 'feed',
        ...(feed?.style ? { style: feed.style } : {}),
        ...(value ? { insert: value } : {}),
      });
    change(next);
  }
  return (
    <div className="widget-block">
      <label>
        主内容组件
        <Choice
          label="主内容组件"
          value={insert?.type ?? 'none'}
          choices={{ none: '无', ...inlineNames }}
          change={(v) =>
            update(
              v === 'none'
                ? undefined
                : { type: v as Insert['type'], position: insert?.position ?? 'before' },
            )
          }
        />
      </label>
      {insert && (
        <>
          <label>
            插入位置
            <Choice
              label="插入位置"
              value={insert.position}
              choices={{ before: '内容前', after: '内容后' }}
              change={(v) => update({ ...insert, position: v as Insert['position'] })}
            />
          </label>
          <label>
            组件标题
            <Input
              size="sm"
              maxLength={32}
              placeholder={inlineNames[insert.type]}
              value={insert.title ?? ''}
              onChange={(e) =>
                update({
                  type: insert.type,
                  position: insert.position,
                  ...(e.target.value ? { title: e.target.value } : {}),
                })
              }
            />
          </label>
          {insert.type === 'outline' && <small>主内容包含标题时才会显示目录。</small>}
        </>
      )}
    </div>
  );
}
