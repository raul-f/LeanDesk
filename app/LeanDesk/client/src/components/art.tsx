const paths: Record<string, string> = {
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
    <div className="row brand">
      <svg viewBox="0 0 40 40" fill="none" aria-hidden="true">
        <path d="M3 7q9-2 16 5v24Q11 30 3 31z" fill="currentColor" />
        <path
          d="M22 12q6-7 15-6v24q-9 0-15 6z"
          fill="currentColor"
          opacity=".55"
        />
        <path d="M22 10v19l10-15V1z" fill="currentColor" />
      </svg>
      Learning Lean
    </div>
  )
}
