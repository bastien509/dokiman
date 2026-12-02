/**
 * Stand-ins for `@kirocrew/app-sdk/ui`, for the layout test only. `Card` copies the
 * class list of the Kiro Crew 0.13.1 dashboard's Card (assets/ui-*.js): it renders
 * `card-glow ...`, and the dashboard CSS gives `.card-glow` `overflow:hidden`, which is
 * what lets a card shrink to nothing inside a height-bounded flex column.
 */
import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react'

export function Card({ children, className = '' }: { children?: ReactNode; className?: string }) {
  return <div className={`card-glow border border-border bg-card rounded-lg px-2 md:px-5 py-5 mb-4 animate-rise shadow-sm transition-all ${className}`}>{children}</div>
}
export function CardTitle({ children }: { children?: ReactNode }) {
  return <h3 className="text-sm font-semibold tracking-tight text-text-strong mb-3.5 flex items-center gap-2">{children}</h3>
}
export function PageHeader({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2 px-4 md:px-6 pt-2 pb-3" data-testid="page-header">
      <div className="min-w-0">
        <div className="text-2xl font-bold">{title}</div>
        {subtitle && <div className="text-muted text-sm mt-1">{subtitle}</div>}
      </div>
    </div>
  )
}
export const Btn = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { primary?: boolean; danger?: boolean }>(
  ({ primary: _p, danger: _d, ...rest }, ref) => <button ref={ref} {...rest} />,
)
