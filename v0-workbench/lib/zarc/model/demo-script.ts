import type { Dispatch } from 'react'
import type { Action, StudioState } from '../store'
import type { View } from '../types'
import { digest } from './compat'
import { DEFAULT_INSTALLED } from './genesis'
import { buildEvidencePackage, downloadJson } from './evidence-package'

export interface DemoStep {
  title: string
  detail: string
  view: View
  cta: string
  run: (s: StudioState, d: Dispatch<Action>) => void
  done?: (s: StudioState) => boolean
}

const go = (d: Dispatch<Action>, view: View) => d({ type: 'view', view })

export const DEMO_STEPS: DemoStep[] = [
  {
    title: 'Open the Genesis digital twin',
    detail: 'A battery-electric reference vehicle: one central computer, five zone controllers, and ECUs from fictional suppliers. A reference regression baseline is recorded first.',
    view: 'vehicle',
    cta: 'Open vehicle',
    run: (s, d) => {
      d({ type: 'restoreDefaults' })
      if (!s.campaigns.some((c) => digest(c.installed) === digest(DEFAULT_INSTALLED))) d({ type: 'runCampaign', label: 'Reference configuration' })
      go(d, 'vehicle')
    },
  },
  { title: 'Inspect the E/E architecture', detail: 'Central compute, zonal backbone ring and CAN-FD edges. Every node shows its installed component and CPU load.', view: 'architecture', cta: 'Open architecture', run: (_, d) => go(d, 'architecture') },
  { title: 'Select the ESC chassis ECU', detail: 'The Stability Control unit from Aster Mobility hosts ABS and traction control at ASIL D.', view: 'architecture', cta: 'Select ESC', run: (_, d) => d({ type: 'select', selection: { kind: 'node', id: 'esc' }, view: 'architecture' }), done: (s) => s.selection?.kind === 'node' && s.selection.id === 'esc' },
  { title: 'Review its contracts and signals', detail: 'ESC provides ChassisDynamics: vehicle.speed in km/h, wheel speeds, brake pressure. Five consumers depend on it.', view: 'contracts', cta: 'Open contract', run: (_, d) => d({ type: 'select', selection: { kind: 'contract', id: 'ct-chassis' }, view: 'contracts' }) },
  { title: 'Observe the running services', detail: 'Start the simulation and watch the publish/subscribe channels deliver messages between runtime instances.', view: 'runtime', cta: 'Start simulation', run: (s, d) => { if (s.run !== 'running') d({ type: 'start' }); go(d, 'runtime') }, done: (s) => s.run !== 'stopped' },
  { title: 'Find alternative ESC components', detail: 'The catalog lists every chassis ECU from four suppliers, checked live against the ESC slot.', view: 'catalog', cta: 'Open catalog', run: (_, d) => { d({ type: 'catalogSlot', slotId: 'esc' }); go(d, 'catalog') } },
  { title: 'Compare alternatives', detail: 'Side-by-side specification: compute, memory, ASIL capability, interfaces, and the unit of vehicle.speed.', view: 'catalog', cta: 'Compare four ESCs', run: (_, d) => { d({ type: 'catalogSlot', slotId: 'esc' }); d({ type: 'compare', ids: ['cmp-aster-esc9', 'cmp-borealis-bsc410', 'cmp-corvane-vsc7', 'cmp-delta-dk3'] }); go(d, 'catalog') } },
  { title: 'Attempt an incompatible replacement', detail: 'Install Borealis BSC-410. ZARC refuses: ChassisDynamics 1.x, only ASIL B, and not enough CPU for the hosted ESC services.', view: 'catalog', cta: 'Try Borealis BSC-410', run: (_, d) => { d({ type: 'catalogSlot', slotId: 'esc' }); d({ type: 'install', slotId: 'esc', componentId: 'cmp-borealis-bsc410' }); go(d, 'catalog') }, done: (s) => s.demo.attemptedIncompatible },
  { title: 'Understand a semantic mismatch', detail: 'Corvane VSC-7 looks equivalent on paper, but publishes vehicle.speed in m/s. Five consumers expect km/h, so substitution is refused.', view: 'catalog', cta: 'Check Corvane VSC-7', run: (_, d) => { d({ type: 'catalogSlot', slotId: 'esc' }); d({ type: 'checkCompat', slotId: 'esc', componentId: 'cmp-corvane-vsc7' }); go(d, 'catalog') } },
  { title: 'Select a compatible component', detail: 'Delta Kinetik DK-ESC 3 provides ChassisDynamics 2.4, a backward-compatible minor update of the project contract, at ASIL D.', view: 'catalog', cta: 'Check DK-ESC 3', run: (_, d) => { d({ type: 'catalogSlot', slotId: 'esc' }); d({ type: 'checkCompat', slotId: 'esc', componentId: 'cmp-delta-dk3' }); go(d, 'catalog') } },
  { title: 'Validate interfaces and resources', detail: 'Every signal unit, range, period, ASIL level, CPU, memory, network and power budget is checked in the report.', view: 'catalog', cta: 'Show report', run: (_, d) => { d({ type: 'checkCompat', slotId: 'esc', componentId: 'cmp-delta-dk3' }); go(d, 'catalog') } },
  { title: 'Preview affected functions', detail: 'Hosted services, dependent services in other nodes, signals, and vehicle functions touched by the change.', view: 'catalog', cta: 'Show impact', run: (_, d) => go(d, 'catalog') },
  { title: 'Install the replacement', detail: 'The ESC runtime redeploys on DK-ESC 3. The change is recorded and can be undone.', view: 'catalog', cta: 'Install DK-ESC 3', run: (_, d) => { d({ type: 'install', slotId: 'esc', componentId: 'cmp-delta-dk3' }); go(d, 'catalog') }, done: (s) => s.installed.esc === 'cmp-delta-dk3' },
  { title: 'Execute the same scenario', detail: 'The identical synthetic drive is replayed from t = 0 on the new hardware.', view: 'vehicle', cta: 'Re-run scenario', run: (_, d) => { d({ type: 'stop' }); d({ type: 'start' }); go(d, 'vehicle') } },
  { title: 'Observe signals and runtime', detail: 'Services re-registered, channels publishing, CPU load now measured against DK-ESC 3 capacity.', view: 'runtime', cta: 'Open runtime', run: (_, d) => go(d, 'runtime') },
  { title: 'Run the regression campaign', detail: 'Latency, CPU, memory, contract conformance and power tests on every ECU, with the configuration digest recorded.', view: 'demo', cta: 'Run regression', run: (_, d) => { d({ type: 'runCampaign' }); go(d, 'demo') }, done: (s) => s.campaigns.some((c) => digest(c.installed) === digest(s.installed) && digest(s.installed) !== digest(DEFAULT_INSTALLED)) },
  { title: 'Compare measurements', detail: 'Before and after values side by side for every test, with the delta and pass state.', view: 'demo', cta: 'Show comparison', run: (_, d) => go(d, 'demo') },
  { title: 'Compare architecture and resources', detail: 'The architecture diff shows the swapped node and its compute, memory and power changes.', view: 'architecture', cta: 'Open diff', run: (_, d) => d({ type: 'select', selection: { kind: 'node', id: 'esc' }, view: 'architecture' }) },
  {
    title: 'Generate the evidence package',
    detail: 'A JSON package with provenance, findings, campaigns, comparison and a content digest. Clearly marked synthetic.',
    view: 'demo',
    cta: 'Download package',
    run: (s, d) => {
      const pkg = buildEvidencePackage(s.installed, s.contracts, s.campaigns, s.past)
      downloadJson(`genesis-evidence-${pkg.packageDigest}.json`, pkg)
      d({ type: 'demoExported' })
      d({ type: 'toast', text: `Evidence package ${pkg.packageDigest} downloaded` })
    },
    done: (s) => s.demo.exported,
  },
  { title: 'Restore the original configuration', detail: 'One action returns Genesis to the reference allocation. History keeps the full trail.', view: 'architecture', cta: 'Restore reference', run: (_, d) => { d({ type: 'restoreDefaults' }); go(d, 'architecture') }, done: (s) => digest(s.installed) === digest(DEFAULT_INSTALLED) },
]
