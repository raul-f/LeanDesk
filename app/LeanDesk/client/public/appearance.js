// Runs before the first paint, independently of the editor bundle.
// This hint never seeds the database or changes application settings.
;(() => {
  try {
    const root = document.documentElement
    const hint = JSON.parse(localStorage.getItem('desk.preview') || 'null')
    const palette = hint?.palette ?? localStorage.getItem('desk.palette')
    const mode = hint?.mode ?? localStorage.getItem('desk.mode')
    if (['Jade', 'Azure', 'Sienna', 'Iris'].includes(palette))
      root.dataset.palette = palette
    root.classList.toggle(
      'dark',
      mode === 'Dark' ||
        (mode === 'System' &&
          matchMedia('(prefers-color-scheme: dark)').matches),
    )
  } catch {}
})()
