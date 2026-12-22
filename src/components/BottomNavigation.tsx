import {
  LayoutDashboard,
  DoorOpen,
  Gauge,
  ReceiptText,
  Ellipsis,
} from 'lucide-react'
const items = [
  ['Tổng quan', LayoutDashboard],
  ['Phòng', DoorOpen],
  ['Ghi số', Gauge],
  ['Phiếu', ReceiptText],
  ['Khác', Ellipsis],
] as const
export type Tab = (typeof items)[number][0]
export default function BottomNavigation({
  active,
  select,
}: {
  active: Tab
  select: (tab: Tab) => void
}) {
  return (
    <nav aria-label="Điều hướng chính">
      <div className="mx-auto grid max-w-3xl grid-cols-5">
        {items.map(([label, Icon]) => (
          <button
            key={label}
            aria-current={active === label ? 'location' : undefined}
            onClick={() => select(label)}
          >
            <Icon />
            {label}
          </button>
        ))}
      </div>
    </nav>
  )
}
