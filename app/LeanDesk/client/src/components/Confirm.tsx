import { useEffect, useRef, type ReactNode } from 'react'

type Props = {
  title: string
  children: ReactNode
  action: string
  cancel: () => void
  accept: () => void
  disabled?: boolean
}

export function Confirm({
  title,
  children,
  action,
  cancel,
  accept,
  disabled,
}: Props) {
  const modal = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = modal.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={modal}
      className="confirm"
      aria-labelledby="confirm-title"
      aria-describedby="confirm-body"
      onCancel={(event) => {
        event.preventDefault()
        cancel()
      }}
    >
      <h2 id="confirm-title">{title}</h2>
      <p id="confirm-body">{children}</p>
      <div className="row">
        <button className="ui tool" onClick={cancel}>
          Cancel
        </button>
        <button
          className="ui tool primary"
          disabled={disabled}
          onClick={accept}
        >
          {action}
        </button>
      </div>
    </dialog>
  )
}
