import type { ReactNode, ComponentProps } from 'react'
import { buttonProps } from './button'

// Static exports never hydrate. Keep native form behavior without the app's hydration guard.
export function StaticReset({ label, children }: { label: string; children: ReactNode }) {
  return (
    <button type="reset" aria-label={label}>
      {children}
    </button>
  )
}

export function StaticSwitch({ name }: { name: string }) {
  return <input type="checkbox" role="switch" name={name} />
}

export function StaticButton({
  variant = 'outline',
  size = 'default',
  ...props
}: ComponentProps<'button'> & NonNullable<Parameters<typeof buttonProps>[0]>) {
  return <button type="button" {...buttonProps({ variant, size })} {...props} />
}
export function StaticInput(props: ComponentProps<'input'>) {
  return <input data-slot="input" data-size="default" data-variant="outline" {...props} />
}
export function ComparisonRange({ label }: { label: string }) {
  return <input type="range" aria-label={label} min={0} max={100} defaultValue={12} />
}
export function StaticText(props: ComponentProps<'textarea'>) {
  return <textarea data-slot="textarea" {...props} />
}
