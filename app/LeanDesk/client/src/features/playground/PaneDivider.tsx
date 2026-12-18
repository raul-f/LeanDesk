import { usePref } from '../../hooks/usePref'

// The divider is hidden when the panes stack. The stored ratio survives rotation.
export function PaneDivider() {
  const [value, set] = usePref('split', '57')
  const width = Number(value)
  const percent =
    Number.isFinite(width) && width >= 42 && width <= 66 ? width : 57
  function resize(next: number) {
    set(String(Math.max(42, Math.min(66, Math.round(next)))))
  }
  return (
    <div
      className="divider"
      role="separator"
      tabIndex={0}
      aria-label="Editor width"
      aria-orientation="vertical"
      aria-valuemin={42}
      aria-valuemax={66}
      aria-valuenow={percent}
      aria-valuetext={percent + '%'}
      title="Resize panes · Double-click to reset"
      ref={(node) => {
        node?.parentElement?.style.setProperty('--split', percent + '%')
      }}
      onKeyDown={(e) => {
        const positions: Record<string, number> = {
          ArrowLeft: percent - 2,
          ArrowRight: percent + 2,
          Home: 42,
          End: 66,
          Enter: 57,
        }
        if (Object.hasOwn(positions, e.key)) {
          e.preventDefault()
          resize(positions[e.key])
        }
      }}
      onDoubleClick={() => resize(57)}
      onPointerDown={(e) => {
        if (e.button === 0) e.currentTarget.setPointerCapture(e.pointerId)
      }}
      onPointerMove={(e) => {
        const bar = e.currentTarget
        if (!bar.hasPointerCapture(e.pointerId)) return
        const { left, width } = bar.parentElement!.getBoundingClientRect()
        resize((100 * (e.clientX - left)) / width)
      }}
    />
  )
}
