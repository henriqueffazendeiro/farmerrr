'use client'

import { useState, type ReactNode } from 'react'

type Tab = { id: string; label: string; count: number; content: ReactNode }

/** As listas do admin, uma de cada vez. */
export function AdminTabs({ tabs }: { tabs: Tab[] }) {
  const [selected, setSelected] = useState(tabs[0].id)
  return (
    <section>
      <div className="flex gap-6 border-b border-line" role="group" aria-label="Escolher lista">
        {tabs.map((tab) => (
          <button key={tab.id} type="button" aria-pressed={tab.id === selected} onClick={() => setSelected(tab.id)}
            className={`-mb-px cursor-pointer border-b-2 pb-3 text-sm font-medium transition-colors ${tab.id === selected
              ? 'border-accent text-fg' : 'border-transparent text-fg-muted hover:text-fg'}`}>
            {tab.label} <span className="nums ml-1 font-normal text-fg-subtle">{tab.count}</span>
          </button>
        ))}
      </div>
      {tabs.map((tab) => <div key={tab.id} hidden={tab.id !== selected}>{tab.content}</div>)}
    </section>
  )
}
