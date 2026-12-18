const paths: Record<string, string> = {
  settings:
    'M3 6h3m4 0h11M3 12h11m4 0h3M3 18h5m4 0h9M10 6a2 2 0 1 1-4 0a2 2 0 1 1 4 0M18 12a2 2 0 1 1-4 0a2 2 0 1 1 4 0M12 18a2 2 0 1 1-4 0a2 2 0 1 1 4 0',
  play: 'M3 4h18v16H3zM3 9h18m-7 0v11M6 13l2 2-2 2m3 0h2',
  pin: 'M14 3l7 7-2 1-2-1-4 5-.2 3-1.6 1.5-7-7L6 11l3-.2 5-4-1-2zM7.8 16.2 3 21',
  trash: 'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7',
  plus: 'M5 12h14M12 5v14',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  time: 'M3 4v6h6M3.5 10a9 9 0 1 1 .7 6M12 7v5l3 2',
  text: 'M5 8V5h14v3m-7-3v14m-4 0h8',
  checkcircle: 'M21 12a9 9 0 1 1-9-9q2 0 4 1M8 11l4 4 9-10',
  palette:
    'M20 12a8.5 8.5 0 1 0-9 9c3 0 3-2 2-3s-1-4 2-4h3q2 0 2-2zM7 12h.5M10 8h.5m4 0h.5',
  expand: 'M8 4H4v4m12-4h4v4M4 16v4h4m12-4v4h-4',
  reduce: 'M4 8h4V4m8 0v4h4M4 16h4v4m8 0v-4h4',
  save: 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  restart: 'M3 11a9 9 0 1 1 2 7M3 4v7h7',
  monitor: 'M2 4h20v13H2zM8 21h8m-4-4v4',
  next: 'M9 5l7 7-7 7',
  prev: 'M15 5l-7 7 7 7',
  down: 'M5 9l7 7 7-7',
  book: 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
  path: 'M6 7v10M12 5h9M12 12h6M12 19h9 M9 5a3 3 0 1 1-6 0 3 3 0 1 1 6 0M9 19a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  moon: 'M20.5 14A9 9 0 0 1 10 3.5 9 9 0 1 0 20.5 14Z',
  sun: 'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M19 5l-1.4 1.4M6.4 17.6 5 19',
  help: 'M22 12A10 10 0 1 1 2 12a10 10 0 1 1 20 0M9 9a3 3 0 1 1 5 2.2Q12 12.5 12 14M12 17h.01',
  file: 'M14 2H5v20h14V7l-5-5v6h5M8 13h8m-8 4h5',
  copy: 'M9 8h10a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H10a2 2 0 0 1-2-2V9q0-1 1-1M15 4V3H5a2 2 0 0 0-2 2v10h1',
  target:
    'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0M12 12h.01',
  code: 'M7 7l-5 5 5 5M17 7l5 5-5 5M14 4l-4 16',
  info: 'M22 12A10 10 0 1 1 2 12a10 10 0 1 1 20 0M12 11v5M12 7h.01',
  keys: 'M2 5h20v14H2zM6 9h.1m3 0h.1m3 0h.1m3 0h.1m3 0h.1M6 12h.1m3 0h.1m3 0h.1m3 0h.1m3 0h.1M8 15h8',
  check: 'M4 12l5 5L20 6',
  x: 'M5 5l14 14M19 5 5 19',
}

export function I({ n }: { n: string }) {
  return (
    <svg className="ico" aria-hidden="true" viewBox="0 0 24 24">
      <path d={paths[n]} />
    </svg>
  )
}
export function Brand() {
  return (
    <span className="row brand">
      <svg viewBox="0 0 40 40" fill="none" aria-hidden="true">
        <path d="M3 7q9-2 16 5v24Q11 30 3 31z" fill="currentColor" />
        <path
          d="M22 12q6-7 15-6v24q-9 0-15 6z"
          fill="currentColor"
          opacity=".55"
        />
        <path d="M22 10v19l10-15V1z" fill="currentColor" />
      </svg>
      LeanDesk
    </span>
  )
}

const waves = [24, 48].map((n) =>
  Array.from({ length: n + 1 }, (_, i) => {
    const u = i / n
    return (
      <path
        key={i}
        d={`M0 ${44 + u * 25} C92 ${5 + 100 * u} 109 ${87 - 140 * u} 204 ${57 - 30 * u} S315 ${5 + 102 * u} 424 ${24 + 32 * u}`}
      />
    )
  }),
)
export function Wave({ large = false }: { large?: boolean }) {
  return (
    <svg
      aria-hidden="true"
      className="wave"
      viewBox="0 0 420 94"
      preserveAspectRatio="none"
      fill="none"
      stroke="currentColor"
      strokeWidth=".85"
    >
      {waves[large ? 1 : 0]}
    </svg>
  )
}
export function Seal() {
  return (
    <svg
      aria-hidden="true"
      className="seal"
      viewBox="0 0 200 200"
      stroke="currentColor"
      strokeWidth=".6"
      fill="none"
    >
      {Array.from({ length: 43 }, (_, i) => (
        <ellipse
          key={i}
          cx="100"
          cy="100"
          rx="89"
          ry="39"
          transform={`rotate(${i * 4.186} 100 100)`}
        />
      ))}
    </svg>
  )
}
