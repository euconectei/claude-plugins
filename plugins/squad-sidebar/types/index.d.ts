export type Agent = { label: string; done: boolean; stopped?: boolean }
export type Phase = { name: string; state: 'done' | 'running' | 'stopped' | 'pending'; agents: Agent[] }
export type Snapshot = {
  lang: 'pt' | 'en'
  run: string
  isRunning: boolean
  phases: Phase[]
  agentsDone: number
  agentsRunning: number
  agentsStopped: number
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
