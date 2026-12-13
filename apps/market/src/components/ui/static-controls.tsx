import type { ReactNode } from 'react'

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
