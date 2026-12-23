export default function RoomTile({
  code,
  status,
  overdue,
  label,
  disabled,
  onClick,
}: {
  code: string
  status: string
  overdue?: boolean
  label?: string
  disabled?: boolean
  onClick: () => void
}) {
  return (
    <button
      aria-label={label}
      data-state={status}
      disabled={disabled}
      onClick={onClick}
    >
      <b>{code}</b>
      <span>{status}</span>
      {overdue && <span className="debt-badge">Quá hạn</span>}
    </button>
  )
}
