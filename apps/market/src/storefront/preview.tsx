import type { Preset } from '../../../../packages/recipe-core/src/preset'

export function Preview({
  preset: p,
  before = false,
  zh = false,
}: {
  preset: Preset
  before?: boolean
  zh?: boolean
}) {
  const host = p.hosts[0]
  const video = host === 'www.youtube.com',
    git = host === 'github.com',
    reddit = host === 'www.reddit.com'
  const theme = before ? {} : p.theme
  const ink = theme.text || '#272630',
    paper = theme.bg || '#fff'
  const accent = theme.accent || (reddit ? '#f36430' : git ? '#795dc6' : '#5792d6')
  const panels = before ? [] : p.widgets
  const assistant = (git || video) && panels.some((w) => w.type === 'pulse')
  const galleries = panels.filter(
    (w) => w.type === 'gallery' && (w.source === 'inspiration' || w.source === 'rediscover'),
  )
  const duo = galleries.length === 2 && galleries.every((w) => w.position !== 'sidebar')
  const reading = !before && p.reading
  const side =
    before || (!p.hide.some((k) => k === 'sidebar' || (k === 'trends' && !panels.length)) && !git)
  const label = panels.find((item) => item.position === 'right') ?? panels[0]
  const left = duo ? 126 : git && !before ? 128 : video || reddit ? 24 : 100
  const width = assistant
    ? 324 - left
    : duo
      ? 248
      : side
        ? video || reddit
          ? 330
          : before
            ? 258
            : Math.min(305, p.layout.feedWidth * 0.43)
        : 500 - left - 24
  const lines = (n: number, w: number) =>
    Array.from({ length: n }, (_, i) => (
      <rect
        key={i}
        x="0"
        y={i * 12}
        width={i === n - 1 ? w * 0.67 : w}
        height="5"
        rx="2.5"
        fill={ink}
        opacity=".18"
      />
    ))
  return (
    <svg viewBox="0 0 500 300" aria-hidden="true" className="mock">
      <rect width="500" height="300" fill={paper} />
      <g fill={ink}>
        <circle cx="17" cy="14" r="4" opacity=".4" />
        <circle cx="30" cy="14" r="4" opacity=".24" />
        <circle cx="43" cy="14" r="4" opacity=".14" />
        <rect x="0" y="28" width="500" height="1" opacity=".15" />
      </g>
      <text x="250" y="18" textAnchor="middle" fontSize="11" fill={ink}>
        {host?.replace('www.', '')}
      </text>
      {p.base === 'x' && !duo && (
        <g transform="translate(18 58)">
          <text fill={ink} fontWeight="900" fontSize="24">
            𝕏
          </text>
          {Array.from({ length: before || !p.hide.includes('premium') ? 7 : 4 }, (_, i) => (
            <g key={i} transform={'translate(0 ' + (21 + i * 21) + ')'}>
              <circle cx="5" cy="3" r="5" fill={ink} opacity=".65" />
              <rect x="18" width={38 + (i % 3) * 7} height="6" rx="3" fill={ink} opacity=".35" />
            </g>
          ))}
          <rect y="176" width="66" height="21" fill={accent} rx="11" />
        </g>
      )}
      {reading && (
        <g transform={'translate(' + left + ' 39)'}>
          <rect width={width} height="24" rx="12" fill={accent} opacity=".1" />
          <text x="12" y="16" fontSize="11" fontWeight="600" fill={ink}>
            {p.timeline === 'for-you' ? 'For you' : 'Following'}
          </text>
          <path
            transform={'translate(' + (width - 22) + ' 6)'}
            d="M0 0H9V12L4.5 9 0 12Z"
            fill={accent}
          />
        </g>
      )}
      {duo &&
        galleries.map((w, i) => (
          <g key={i} transform={'translate(' + (i ? 386 : 10) + ' 38)'}>
            <text x="2" y="12" fill={ink} fontWeight="700" fontSize="11">
              {'sort' in w && w.sort === 'random' ? 'Explore' : 'Popular'}
            </text>
            {Array.from({ length: 5 }, (_, j) => (
              <g key={j} transform={'translate(0 ' + (20 + j * 48) + ')'}>
                <rect
                  width="104"
                  height="41"
                  rx="7"
                  fill={['#bddece', '#eec6da', '#c3d2ef', '#f6d3a6', '#d2c6ef'][(j + 2 * i) % 5]}
                />
                <circle cx={24 + j * 12} cy="14" r="9" fill="#fffbec" />
                <path
                  d={
                    j % 2
                      ? 'M0 32 Q30 4 64 25 T104 18 V35 Q104 41 98 41 H6 Q0 41 0 35Z'
                      : 'M0 27L20 14 52 29 84 10 104 24V35Q104 41 98 41H6Q0 41 0 35Z'
                  }
                  fill={ink}
                  opacity=".35"
                />
                <circle cx="12" cy="31" r="6" fill="white" />
                <rect x="22" y="30" width="38" height="3" rx="1.5" fill="white" />
              </g>
            ))}
          </g>
        ))}
      {video ? (
        <g transform="translate(24 48)">
          <svg
            width={width}
            height={width * 0.5}
            viewBox="0 0 450 225"
            preserveAspectRatio="xMidYMid slice"
          >
            <rect width="450" height="225" fill="#f89f80" />
            <circle cx="306" cy="102" r="68" fill="#ffe7ac" />
            <path fill="#bf5563" d="M0 180L108 66 240 178 360 140 450 70V225H0Z" />
            <path fill="#623859" d="M0 100L146 151 202 190 330 170 450 109V225H0Z" />
            <circle cx="225" cy="112" r="30" fill="#211923" opacity=".85" />
            <path fill="white" d="M218 99v26l21-13z" />
          </svg>
          <g transform={'translate(0 ' + (width * 0.5 + 13) + ')'}>{lines(3, width * 0.75)}</g>
        </g>
      ) : git ? (
        <g fill={ink}>
          {!before && (
            <g transform="translate(18 66)">
              <text fontSize="13" fontWeight="bold">
                Outline
              </text>
              <g transform="translate(0 18)">{lines(6, 83)}</g>
            </g>
          )}
          <g transform={'translate(' + left + ' 77)'}>
            <text fontWeight="bold" fontSize="23">
              README.md
            </text>
            <g transform="translate(0 20)">{lines(3, width * 0.9)}</g>
            <rect y="68" width={width} height="74" rx={before ? 0 : 12} fill="#25242b" />
            <text x="16" y="96" fill="#fabbd6" fontFamily="monospace" fontSize="14">
              $ pnpm install
            </text>
            <text x="16" y="121" fill="#b0dfcb" fontFamily="monospace" fontSize="14">
              $ pnpm dev
            </text>
            <g transform="translate(0 162)">{lines(3, width * 0.8)}</g>
          </g>
        </g>
      ) : (
        [0, 1, 2].map((i) => (
          <g
            key={i}
            transform={
              'translate(' +
              left +
              ' ' +
              ((reading ? 76 : 50) + i * (reddit && !before ? 78 : 98)) +
              ')'
            }
          >
            <circle cx="14" cy="14" r="14" fill={[accent, '#ec9f9a', '#8ebca3'][i]} />
            <rect x="38" y="4" width="76" height="8" rx="4" fill={ink} opacity=".8" />
            <g transform="translate(38 24)">{lines(3, width - 57)}</g>
            <rect
              y={reddit && !before ? 66 : 81}
              width={width}
              height="1"
              fill={ink}
              opacity=".14"
            />
          </g>
        ))
      )}
      {assistant && (
        <g transform="translate(337 42)" fill={ink}>
          <rect width="151" height="245" rx="10" fill={paper} stroke={ink} strokeOpacity=".18" />
          <circle cx="14" cy="16" r="4" fill="#239669" />
          <text x="24" y="20" fontSize="11" fontWeight="600">
            {git ? 'GitHub Pilot' : zh ? '学习工作台' : 'Study desk'}
          </text>
          <path d="M0 32H151" stroke={ink} opacity=".14" />
          <text x="11" y="53" fontSize="11" fontWeight="600">
            {git ? 'capx / web' : '01:35 · Transcript'}
          </text>
          <rect x="10" y="64" width="131" height="45" rx="6" fill={accent} opacity=".1" />
          <g transform="translate(18 73)">{lines(3, 113)}</g>
          <text x="12" y="132" fontSize="11" fontWeight="600">
            Codex
          </text>
          <g transform="translate(12 144)">{lines(4, 116)}</g>
          <rect x="10" y="204" width="131" height="29" rx="6" fill={ink} />
          <text x="75" y="222" fontSize="11" textAnchor="middle" fill={paper}>
            {git ? (zh ? '分析这个项目' : 'Analyze project') : zh ? '学习笔记' : 'Study notes'}
          </text>
        </g>
      )}
      {side && !duo && !assistant && (
        <g transform={'translate(' + (left + width + 8) + ' 50)'}>
          {video ? (
            [0, 1, 2, 3].map((i) => (
              <rect
                key={i}
                y={i * 60}
                width="115"
                height="48"
                rx="6"
                fill={['#ffcca9', '#dca4b2', '#9792b2', '#94b4cc'][i]}
              />
            ))
          ) : (
            <>
              <text fontSize="12" fontWeight="bold" fill={ink}>
                {label
                  ? 'title' in label
                    ? label.title.slice(0, 6)
                    : label.type === 'pulse'
                      ? 'Agent'
                      : 'Favorites'
                  : 'Trending'}
              </text>
              {[0, 1, 2, 3].map((i) => (
                <g key={i} transform={'translate(0 ' + (19 + i * 47) + ')'}>
                  {panels.length > 0 && (
                    <circle
                      cx="11"
                      cy="11"
                      r="11"
                      fill={['#f9adc1', '#9b90d7', '#efb662', '#88b2d8'][i]}
                    />
                  )}
                  <g transform={panels.length ? 'translate(29 3)' : 'translate(0 3)'}>
                    {lines(2, panels.length ? 49 : 79)}
                  </g>
                </g>
              ))}
            </>
          )}
        </g>
      )}
    </svg>
  )
}
