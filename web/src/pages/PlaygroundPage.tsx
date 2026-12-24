import {
  ArrowUpFromLine,
  Braces,
  CheckCheck,
  Database,
  GitFork,
  KeyRound,
  LockKeyhole,
  MessageSquareText,
  Sparkles,
  Terminal,
} from 'lucide-react'

const stages = [
  { label: 'Authenticate', icon: KeyRound },
  { label: 'Validate', icon: CheckCheck },
  { label: 'Route', icon: GitFork },
  { label: 'Reserve', icon: LockKeyhole },
  { label: 'Generate', icon: Sparkles },
  { label: 'Save usage', icon: Database },
  { label: 'Respond', icon: ArrowUpFromLine },
]

export function PlaygroundPage() {
  return (
    <>
      <div className="mb-6 flex items-center gap-3">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Playground</h1>
        <span className="rounded-md bg-primary/10 px-2 py-1 text-xs font-medium text-primary">
          Preview
        </span>
      </div>

      <div className="grid grid-cols-1 divide-y divide-border overflow-hidden rounded-xl border border-border bg-card md:grid-cols-2 md:divide-x md:divide-y-0">
        <section>
          <h2 className="pane-heading">
            <Terminal size={18} className="text-primary" aria-hidden="true" />
            Request
            <code className="ml-auto text-xs">
              <span className="text-primary">POST</span> /chat
            </code>
          </h2>
          <div className="p-5">
            <p className="mb-3 text-sm text-muted-foreground">Example request body</p>
            <pre className="whitespace-pre-wrap rounded-lg border border-border bg-background p-4 font-mono text-sm leading-7 sm:min-h-44">
              <code>
                {'{\n  '}
                <span className="text-primary">"message"</span>
                {': "What is SQL?"\n}'}
              </code>
            </pre>
          </div>
        </section>
        <section className="flex flex-col">
          <h2 className="pane-heading">
            <Braces size={18} className="text-primary" aria-hidden="true" />
            Response
          </h2>
          <div className="flex min-h-48 flex-1 flex-col items-center justify-center gap-2 p-5 text-center">
            <MessageSquareText
              size={30}
              strokeWidth={1.5}
              className="mb-2 text-muted-foreground"
              aria-hidden="true"
            />
            <p className="text-sm font-medium">No response yet</p>
            <p className="text-sm text-muted-foreground">This preview doesn’t send requests.</p>
          </div>
        </section>
      </div>

      <section className="mt-8">
        <h2 className="font-medium">Request lifecycle</h2>
        <ol className="mt-5 flex flex-col md:flex-row">
          {stages.map(({ label, icon: Icon }) => (
            <li
              key={label}
              className="relative flex flex-1 items-center gap-3 pb-4 text-sm text-muted-foreground last:pb-0 md:flex-col md:pb-0"
            >
              <span className="z-10 grid size-10 place-items-center rounded-full border border-border bg-muted text-primary">
                <Icon size={18} aria-hidden="true" />
              </span>
              {label}
              <span
                aria-hidden="true"
                className="absolute top-5 left-5 h-full w-px bg-border md:left-1/2 md:h-px md:w-full"
                hidden={label === stages.at(-1)?.label}
              />
            </li>
          ))}
        </ol>
      </section>
    </>
  )
}
