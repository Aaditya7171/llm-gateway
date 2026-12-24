import { ArrowUpRight } from 'lucide-react'
import type { ReactNode } from 'react'

export function AppLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <header className="border-b border-border">
        <div className="container-shell flex h-16 items-center justify-between">
          <div className="flex items-center gap-2.5 text-lg font-semibold tracking-tight">
            <img src="/gateway.svg" width="28" height="28" alt="" />
            LLM Gateway
          </div>
          <a
            className="flex items-center gap-1 rounded py-2 text-sm text-muted-foreground hover:text-primary motion-safe:transition-colors"
            href="https://github.com/Aaditya7171/llm-gateway"
          >
            GitHub <ArrowUpRight size={16} aria-hidden="true" />
          </a>
        </div>
      </header>
      <main className="container-shell py-7 sm:py-10">{children}</main>
    </>
  )
}
