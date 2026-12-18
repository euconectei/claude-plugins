export type Agent = { label: string; done: boolean }
export type Phase = { name: string; state: 'done' | 'running' | 'pending'; agents: Agent[] }
export type Snapshot = {
  lang: 'pt' | 'en'
  run: string
  isRunning: boolean
  phases: Phase[]
  agentsDone: number
  agentsRunning: number
  branch: string
  commits: string[]
  changed: number
  error?: string
}

declare module 'claude-code' {
  interface PluginState {
    'squad-sidebar': { snapshot: Shaped<Snapshot | null> }
  }
}
