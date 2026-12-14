import React from 'react';

/** 设置项一行：左标签 + 右控件，可选副标题 */
export function Row({
  label,
  hint,
  children,
  stacked,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
  stacked?: boolean;
}) {
  return (
    <div className={stacked ? 'row row-stacked' : 'row'}>
      <div className="row-text">
        <span className="row-label">{label}</span>
        {hint && <span className="row-hint">{hint}</span>}
      </div>
      <div className="row-ctl">{children}</div>
    </div>
  );
}
