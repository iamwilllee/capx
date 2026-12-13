import React from 'react';
import type { Preset } from '../lib/recipe';
import { Check } from 'lucide-react';

export function DesignCard({
  preset,
  host,
  original = false,
  sample = false,
}: {
  preset?: Preset;
  host: string;
  original?: boolean;
  sample?: boolean;
}) {
  const design = original ? undefined : preset;
  const theme = design?.theme ?? {};
  const title = original ? '原始页面' : (design?.name ?? (host === 'x.com' ? '我的 X' : '本站默认'));
  const style = {
    '--scene-bg': theme.bg ?? 'var(--capx-surface-2)',
    '--scene-card': theme.surface ?? 'var(--capx-surface)',
    '--scene-ink': theme.text ?? 'var(--capx-text)',
    '--scene-accent': theme.accent ?? '#159b91',
    '--scene-width': Math.min(68, Math.round((design?.layout.feedWidth ?? 620) / 14)) + '%',
    '--scene-radius': Math.min(10, (design?.styles?.post?.radius ?? 12) / 2) + 'px',
  } as React.CSSProperties;
  return (
    <div className="design-card" style={style}>
      <div className="scene" aria-label="配方布局示意图">
        <div className="scene-nav">
          <i />
          {[1, 2, 3, 4].map((n) => (
            <b key={n} />
          ))}
        </div>
        <div className="scene-feed">
          {[0, 1].map((n) => (
            <div className="scene-post" key={n}>
              <i />
              <div>
                <b />
                <b />
                <b />
                {!n && <em />}
              </div>
            </div>
          ))}
        </div>
        {!design?.hide.includes('sidebar') && (
          <div className="scene-side">
            <i />
            <b />
            <b />
            <b />
            <i />
          </div>
        )}
      </div>
      <div className="caption">
        <strong>{title}</strong>
        <span>
          {sample ? (
            '试用配方'
          ) : original ? (
            '临时查看'
          ) : (
            <>
              <Check size={12} />
              {design ? '已启用' : '本站设置'}
            </>
          )}
        </span>
      </div>
    </div>
  );
}
