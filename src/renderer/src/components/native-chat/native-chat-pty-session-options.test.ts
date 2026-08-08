import { beforeEach, describe, expect, it, vi } from 'vitest'
import { codexEffortFromChoices } from '../../../../shared/agent-session-option-catalog'
import {
  clearNativeChatSessionOptionCacheForTests,
  readNativeChatSessionOptionCache,
  seedNativeChatAppliedSessionOptions
} from './native-chat-session-option-cache'
import { createNativeChatPtySessionOptions } from './native-chat-pty-session-options'

describe('native chat PTY session options', () => {
  beforeEach(() => clearNativeChatSessionOptionCacheForTests())

  it('renders nothing when no model list exists at all', () => {
    const surface = createNativeChatPtySessionOptions({
      agent: 'claude',
      scopeKey: 'pty-1',
      initialModels: [],
      mode: 'live',
      dispatchCommand: vi.fn()
    })!
    expect(surface.getSnapshot()).toEqual([])
  })

  it('renders the version-neutral seed picker before any host catalog arrives', () => {
    const surface = createNativeChatPtySessionOptions({
      agent: 'claude',
      scopeKey: 'pty-1',
      mode: 'live',
      dispatchCommand: vi.fn()
    })!

    expect(surface.getSnapshot()[0]).toMatchObject({
      id: 'model',
      valueSource: 'unknown',
      kind: {
        choices: [
          expect.objectContaining({ value: 'fable', label: 'Fable' }),
          expect.objectContaining({ value: 'opus', label: 'Opus' }),
          expect.objectContaining({ value: 'sonnet', label: 'Sonnet' }),
          expect.objectContaining({ value: 'haiku', label: 'Haiku' })
        ]
      }
    })
  })

  it('uses model and effort reported by the live Claude terminal', () => {
    const surface = createNativeChatPtySessionOptions({
      agent: 'claude',
      scopeKey: 'pty-1',
      mode: 'live',
      reportedValues: { model: 'opus', effort: 'medium' },
      dispatchCommand: vi.fn()
    })!

    expect(surface.getSnapshot()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'model',
          valueSource: 'reported',
          kind: expect.objectContaining({ currentValue: 'opus' })
        }),
        expect.objectContaining({
          id: 'effort',
          valueSource: 'reported',
          kind: expect.objectContaining({ currentValue: 'medium' })
        })
      ])
    )
  })

  it('deduplicates the reported Claude latest alias and exposes truthful context', () => {
    const surface = createNativeChatPtySessionOptions({
      agent: 'claude',
      scopeKey: 'pty-1',
      mode: 'live',
      reportedValues: { model: 'claude-opus-5[1m]', effort: 'xhigh' },
      dispatchCommand: vi.fn()
    })!

    const snapshot = surface.getSnapshot()
    expect(snapshot.find(({ id }) => id === 'model')).toMatchObject({
      kind: { currentValue: 'opus' }
    })
    const modelKind = snapshot.find(({ id }) => id === 'model')!.kind as {
      choices: { value: string; label: string }[]
    }
    expect(modelKind.choices).toEqual(
      expect.arrayContaining([expect.objectContaining({ value: 'opus', label: 'Opus' })])
    )
    expect(modelKind.choices.filter(({ value }) => value === 'opus')).toHaveLength(1)
    expect(snapshot.find(({ id }) => id === 'contextWindow')).toMatchObject({
      valueSource: 'reported',
      kind: { currentValue: '1m' }
    })
  })

  it('restores launch-backed values through the tab-to-PTY cache handoff', () => {
    seedNativeChatAppliedSessionOptions('tab-1', 'claude', {
      model: 'opus',
      effort: 'xhigh'
    })
    const surface = createNativeChatPtySessionOptions({
      agent: 'claude',
      scopeKey: 'pty-1',
      fallbackScopeKey: 'tab-1',
      mode: 'live',
      dispatchCommand: vi.fn()
    })!
    expect(surface.getSnapshot()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: 'model', valueSource: 'applied' }),
        expect.objectContaining({ id: 'effort', valueSource: 'applied' }),
        expect.objectContaining({ id: 'fastMode', valueSource: 'unknown' })
      ])
    )
  })

  it('dispatches a Claude effort setter and publishes the full snapshot', async () => {
    seedNativeChatAppliedSessionOptions('pty-1', 'claude', {
      model: 'opus',
      effort: 'xhigh'
    })
    const dispatch = vi.fn()
    const persist = vi.fn()
    const listener = vi.fn()
    const surface = createNativeChatPtySessionOptions({
      agent: 'claude',
      scopeKey: 'pty-1',
      mode: 'live',
      dispatchCommand: dispatch,
      persistSelection: persist
    })!
    surface.subscribe(listener)

    const effortResult = await surface.setOption('effort', 'high')
    expect(dispatch).toHaveBeenCalledWith('/effort high')
    expect(effortResult.snapshot.map(({ id }) => id)).toEqual([
      'model',
      'effort',
      'contextWindow',
      'fastMode'
    ])
    expect(effortResult.snapshot.find(({ id }) => id === 'effort')).toMatchObject({
      valueSource: 'dispatched',
      kind: { currentValue: 'high' }
    })
    expect(listener).toHaveBeenCalledOnce()
    expect(listener.mock.calls.every(([snapshot]) => Array.isArray(snapshot))).toBe(true)
    expect(persist).toHaveBeenCalledWith({
      modelId: 'opus',
      optionId: 'effort',
      value: 'high',
      // Claude tracks a real model here, so this stays a persistable selection.
      adoptModelAsLaunchDefault: true
    })
  })

  it('switches a live Claude session to the 1M model alias', async () => {
    seedNativeChatAppliedSessionOptions('pty-1', 'claude', {
      model: 'opus',
      effort: 'high'
    })
    const dispatch = vi.fn().mockResolvedValue({ outcome: 'applied' })
    const surface = createNativeChatPtySessionOptions({
      agent: 'claude',
      scopeKey: 'pty-1',
      mode: 'live',
      dispatchCommand: dispatch
    })!

    await surface.setOption('contextWindow', '1m')

    expect(dispatch).toHaveBeenCalledWith('/model opus[1m]', {
      detectAgentInteraction: 'claude-model-switch-confirmation',
      expectedChoiceLabel: 'Opus'
    })
  })

  it('keeps a dispatched Claude model, context, and effort ahead of stale telemetry', async () => {
    seedNativeChatAppliedSessionOptions('pty-1', 'claude', {
      model: 'sonnet',
      effort: 'high',
      contextWindow: '1m'
    })
    const surface = createNativeChatPtySessionOptions({
      agent: 'claude',
      scopeKey: 'pty-1',
      mode: 'live',
      dispatchCommand: vi.fn()
    })!

    await surface.setOption('model', 'fable')
    surface.reportSessionOptions({ model: 'sonnet', contextWindow: '1m' })
    surface.reportSessionOptions({ model: 'fable', contextWindow: '1m' })

    expect(surface.getSnapshot()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'model',
          kind: expect.objectContaining({ currentValue: 'fable' })
        }),
        expect.objectContaining({
          id: 'effort',
          kind: expect.objectContaining({ currentValue: 'high' })
        }),
        expect.objectContaining({
          id: 'contextWindow',
          valueSource: 'dispatched',
          kind: expect.objectContaining({ currentValue: 'standard' })
        })
      ])
    )

    surface.reportSessionOptions({
      model: 'fable',
      effort: 'high',
      contextWindow: 'standard'
    })
    expect(surface.getSnapshot().find(({ id }) => id === 'contextWindow')).toMatchObject({
      valueSource: 'reported',
      kind: { currentValue: 'standard' }
    })
  })

  it('keeps a normal Claude model choice native and dispatches the selected model', async () => {
    seedNativeChatAppliedSessionOptions('pty-1', 'claude', {
      model: 'sonnet',
      effort: 'high'
    })
    const dispatch = vi.fn().mockResolvedValue({ outcome: 'applied' })
    const onAgentPicker = vi.fn()
    const surface = createNativeChatPtySessionOptions({
      agent: 'claude',
      scopeKey: 'pty-1',
      mode: 'live',
      dispatchCommand: dispatch,
      onAgentPicker
    })!
    expect(surface.getSnapshot()[0]?.action).toBeUndefined()

    const result = await surface.setOption('model', 'opus')

    expect(dispatch).toHaveBeenCalledWith('/model opus', {
      detectAgentInteraction: 'claude-model-switch-confirmation',
      expectedChoiceLabel: 'Opus'
    })
    expect(onAgentPicker).not.toHaveBeenCalled()
    expect(result.snapshot[0]).toMatchObject({
      valueSource: 'applied',
      kind: { currentValue: 'opus' }
    })
    expect(result.snapshot.find(({ id }) => id === 'effort')).toMatchObject({
      kind: { currentValue: 'high' }
    })
    expect(result.snapshot.find(({ id }) => id === 'contextWindow')).toMatchObject({
      valueSource: 'applied',
      kind: { currentValue: 'standard' }
    })
  })

  it('keeps a confirmed custom Codex model in the picker with effort controls', async () => {
    seedNativeChatAppliedSessionOptions('pty-1', 'codex', {
      model: 'gpt-5.5',
      effort: 'high'
    })
    const surface = createNativeChatPtySessionOptions({
      agent: 'codex',
      scopeKey: 'pty-1',
      initialModels: [{ id: 'gpt-5.5', label: 'GPT-5.5', options: [codexEffortFromChoices()] }],
      mode: 'live',
      dispatchCommand: vi.fn()
    })!

    surface.addCustomModel('gpt-5.6-sol')
    surface.reportSessionOptions({ model: 'gpt-5.6-sol', effort: 'medium' })
    expect(surface.getSnapshot()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: 'effort', kind: expect.objectContaining({ type: 'select' }) })
      ])
    )
    expect(surface.getSnapshot()[0]?.kind).toMatchObject({
      choices: expect.arrayContaining([{ value: 'gpt-5.6-sol', label: 'gpt-5.6-sol' }])
    })
  })

  it('reveals the terminal only when Claude actually requires model-switch interaction', async () => {
    seedNativeChatAppliedSessionOptions('pty-1', 'claude', { model: 'sonnet' })
    const dispatch = vi.fn().mockResolvedValue({ outcome: 'interaction-required' })
    const onAgentPicker = vi.fn()
    const surface = createNativeChatPtySessionOptions({
      agent: 'claude',
      scopeKey: 'pty-1',
      mode: 'live',
      dispatchCommand: dispatch,
      onAgentPicker
    })!

    const result = await surface.setOption('model', 'haiku')

    expect(dispatch).toHaveBeenCalledWith('/model haiku', {
      detectAgentInteraction: 'claude-model-switch-confirmation',
      expectedChoiceLabel: 'Haiku'
    })
    expect(onAgentPicker).toHaveBeenCalledOnce()
    expect(result.snapshot[0]).toMatchObject({
      valueSource: 'applied',
      kind: { currentValue: 'sonnet' }
    })
  })

  it('keeps the prior model and persistence when Claude rejects the switch', async () => {
    seedNativeChatAppliedSessionOptions('pty-1', 'claude', {
      model: 'opus',
      effort: 'high'
    })
    const persist = vi.fn()
    const onAgentPicker = vi.fn()
    const surface = createNativeChatPtySessionOptions({
      agent: 'claude',
      scopeKey: 'pty-1',
      mode: 'live',
      dispatchCommand: vi.fn().mockResolvedValue({ outcome: 'rejected' }),
      persistSelection: persist,
      onAgentPicker
    })!

    await expect(surface.setOption('model', 'haiku')).rejects.toThrow(
      'Claude kept the current model.'
    )

    expect(surface.getSnapshot()[0]).toMatchObject({
      valueSource: 'applied',
      kind: { currentValue: 'opus' }
    })
    expect(persist).not.toHaveBeenCalled()
    expect(onAgentPicker).not.toHaveBeenCalled()
  })

  it('keeps confirmed truth when the switch cannot be verified', async () => {
    seedNativeChatAppliedSessionOptions('pty-1', 'claude', {
      model: 'opus',
      effort: 'high'
    })
    const persist = vi.fn()
    const onAgentPicker = vi.fn()
    const surface = createNativeChatPtySessionOptions({
      agent: 'claude',
      scopeKey: 'pty-1',
      mode: 'live',
      dispatchCommand: vi.fn().mockResolvedValue({ outcome: 'unknown' }),
      persistSelection: persist,
      onAgentPicker
    })!

    await expect(surface.setOption('model', 'haiku')).rejects.toThrow(
      'Could not verify the model change; open the terminal to check.'
    )

    expect(surface.getSnapshot()[0]).toMatchObject({
      valueSource: 'applied',
      kind: { currentValue: 'opus' }
    })
    expect(persist).not.toHaveBeenCalled()
    expect(onAgentPicker).not.toHaveBeenCalled()
  })

  it('sets Fast mode deterministically without a known baseline', async () => {
    seedNativeChatAppliedSessionOptions('pty-1', 'claude', {
      model: 'opus',
      effort: 'high'
    })
    const dispatch = vi.fn()
    const persist = vi.fn()
    const surface = createNativeChatPtySessionOptions({
      agent: 'claude',
      scopeKey: 'pty-1',
      mode: 'live',
      dispatchCommand: dispatch,
      persistSelection: persist
    })!
    const fastBefore = surface.getSnapshot().find(({ id }) => id === 'fastMode')
    expect(fastBefore?.action).toBeUndefined()
    expect(fastBefore?.kind).toMatchObject({ type: 'boolean' })
    const result = await surface.setOption('fastMode', true)
    expect(dispatch).toHaveBeenCalledWith('/fast on')
    expect(result.snapshot.find(({ id }) => id === 'fastMode')).toMatchObject({
      valueSource: 'dispatched',
      kind: { currentValue: true }
    })
    expect(persist).not.toHaveBeenCalled()
  })

  it('reasserts a seeded deterministic target', async () => {
    seedNativeChatAppliedSessionOptions('pty-1', 'claude', {
      model: 'opus',
      effort: 'high',
      fastMode: true
    })
    const dispatch = vi.fn()
    const surface = createNativeChatPtySessionOptions({
      agent: 'claude',
      scopeKey: 'pty-1',
      mode: 'live',
      dispatchCommand: dispatch
    })!

    const result = await surface.setOption('fastMode', true)
    expect(dispatch).toHaveBeenCalledWith('/fast on')
    expect(result.snapshot.find(({ id }) => id === 'fastMode')).toMatchObject({
      valueSource: 'dispatched',
      kind: { type: 'boolean', currentValue: true }
    })
  })

  it('safely reasserts the same absolute Fast mode target', async () => {
    seedNativeChatAppliedSessionOptions('pty-1', 'claude', {
      model: 'opus',
      effort: 'high',
      fastMode: true
    })
    const dispatch = vi.fn()
    const surface = createNativeChatPtySessionOptions({
      agent: 'claude',
      scopeKey: 'pty-1',
      mode: 'live',
      dispatchCommand: dispatch
    })!

    await surface.setOption('fastMode', false)
    dispatch.mockClear()
    const result = await surface.setOption('fastMode', false)
    expect(dispatch).toHaveBeenCalledWith('/fast off')
    expect(result.snapshot.find(({ id }) => id === 'fastMode')).toMatchObject({
      valueSource: 'dispatched',
      kind: { type: 'boolean', currentValue: false }
    })
  })

  it('dispatches the opposite absolute Fast mode target', async () => {
    seedNativeChatAppliedSessionOptions('pty-1', 'claude', {
      model: 'opus',
      effort: 'high',
      fastMode: true
    })
    const dispatch = vi.fn()
    const surface = createNativeChatPtySessionOptions({
      agent: 'claude',
      scopeKey: 'pty-1',
      mode: 'live',
      dispatchCommand: dispatch
    })!

    await surface.setOption('fastMode', false)
    dispatch.mockClear()
    const result = await surface.setOption('fastMode', true)
    expect(dispatch).toHaveBeenCalledWith('/fast on')
    expect(result.snapshot.find(({ id }) => id === 'fastMode')).toMatchObject({
      valueSource: 'dispatched',
      kind: { type: 'boolean', currentValue: true }
    })
  })

  it('tracks a session-only deterministic Fast mode command without persisting', async () => {
    seedNativeChatAppliedSessionOptions('pty-1', 'claude', {
      model: 'opus',
      effort: 'high',
      fastMode: true
    })
    const dispatch = vi.fn()
    const persist = vi.fn()
    const surface = createNativeChatPtySessionOptions({
      agent: 'claude',
      scopeKey: 'pty-1',
      mode: 'live',
      dispatchCommand: dispatch,
      persistSelection: persist
    })!

    const result = await surface.setOption('fastMode', false)
    expect(dispatch).toHaveBeenCalledWith('/fast off')
    expect(result.snapshot.find(({ id }) => id === 'fastMode')).toMatchObject({
      valueSource: 'dispatched',
      kind: { type: 'boolean', currentValue: false }
    })
    expect(result.snapshot.find(({ id }) => id === 'fastMode')?.action).toBeUndefined()
    expect(persist).not.toHaveBeenCalled()
  })

  it('serializes concurrent setOption calls so later writes win in order', async () => {
    seedNativeChatAppliedSessionOptions('pty-1', 'claude', {
      model: 'opus',
      effort: 'high',
      fastMode: true
    })
    let releaseFirst: (() => void) | undefined
    const dispatch = vi.fn((command: string) => {
      if (command === '/fast off') {
        return new Promise<void>((resolve) => {
          releaseFirst = resolve
        })
      }
      return Promise.resolve()
    })
    const surface = createNativeChatPtySessionOptions({
      agent: 'claude',
      scopeKey: 'pty-1',
      mode: 'live',
      dispatchCommand: dispatch
    })!

    const first = surface.setOption('fastMode', false)
    const second = surface.setOption('effort', 'low')
    // Why: appliers queue on microtasks — wait for the first dispatch to start.
    await vi.waitFor(() => expect(dispatch).toHaveBeenCalledTimes(1))
    // Second stays queued until first finishes.
    expect(dispatch).not.toHaveBeenCalledWith('/effort low')
    releaseFirst?.()
    await first
    await second
    expect(dispatch).toHaveBeenCalledWith('/effort low')
    expect(surface.getSnapshot().find(({ id }) => id === 'effort')).toMatchObject({
      kind: { currentValue: 'low' }
    })
    expect(surface.getSnapshot().find(({ id }) => id === 'fastMode')).toMatchObject({
      kind: { currentValue: false }
    })
  })

  it('can set Fast mode after a typed picker command clears tracking', async () => {
    seedNativeChatAppliedSessionOptions('pty-1', 'claude', {
      model: 'opus',
      effort: 'high'
    })
    const dispatch = vi.fn()
    const surface = createNativeChatPtySessionOptions({
      agent: 'claude',
      scopeKey: 'pty-1',
      mode: 'live',
      dispatchCommand: dispatch
    })!

    // Typed `/fast` clears any prior tracking; option stays unknown.
    surface.recordOutgoingCommand('/fast')
    expect(surface.getSnapshot().find(({ id }) => id === 'fastMode')).toMatchObject({
      valueSource: 'unknown'
    })

    await surface.setOption('fastMode', true)
    expect(dispatch).toHaveBeenCalledWith('/fast on')
    expect(surface.getSnapshot().find(({ id }) => id === 'fastMode')).toMatchObject({
      valueSource: 'dispatched',
      kind: { currentValue: true }
    })
  })

  it('does not re-assert absolute state when a typed flip clears tracking mid-dispatch', async () => {
    seedNativeChatAppliedSessionOptions('pty-1', 'claude', {
      model: 'opus',
      effort: 'high',
      fastMode: true
    })
    let resolveDispatch: (() => void) | undefined
    const dispatch = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveDispatch = resolve
        })
    )
    const surface = createNativeChatPtySessionOptions({
      agent: 'claude',
      scopeKey: 'pty-1',
      mode: 'live',
      dispatchCommand: dispatch
    })!

    const pending = surface.setOption('fastMode', false)
    await vi.waitFor(() => expect(dispatch).toHaveBeenCalled())
    // Why: typed `/fast` during await must win — do not write the picker value after.
    surface.recordOutgoingCommand('/fast')
    resolveDispatch?.()
    await pending
    expect(surface.getSnapshot().find(({ id }) => id === 'fastMode')).toMatchObject({
      valueSource: 'unknown'
    })
  })

  it('does not write flip state onto a model that changed mid-dispatch', async () => {
    seedNativeChatAppliedSessionOptions('pty-1', 'claude', {
      model: 'opus',
      effort: 'high',
      fastMode: true
    })
    let resolveDispatch: (() => void) | undefined
    const dispatch = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveDispatch = resolve
        })
    )
    const surface = createNativeChatPtySessionOptions({
      agent: 'claude',
      scopeKey: 'pty-1',
      mode: 'live',
      dispatchCommand: dispatch
    })!

    const pending = surface.setOption('fastMode', false)
    await vi.waitFor(() => expect(dispatch).toHaveBeenCalled())
    surface.recordOutgoingCommand('/model sonnet')
    resolveDispatch?.()
    await pending
    expect(surface.getSnapshot().find(({ id }) => id === 'model')).toMatchObject({
      kind: { currentValue: 'sonnet' }
    })
    // Why: only opus carries fastMode in the catalog. The aborted flip must not
    // pollute the destination model bucket, and must not rewrite the source.
    const cached = readNativeChatSessionOptionCache('pty-1')
    expect(cached?.valuesByModel.sonnet?.fastMode).toBeUndefined()
    expect(cached?.valuesByModel.opus?.fastMode).toMatchObject({
      value: true,
      source: 'applied'
    })
  })

  it('does not commit a non-flip option onto a model that changed mid-dispatch', async () => {
    seedNativeChatAppliedSessionOptions('pty-1', 'claude', {
      model: 'opus',
      effort: 'high'
    })
    let resolveDispatch: (() => void) | undefined
    const dispatch = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveDispatch = resolve
        })
    )
    const persist = vi.fn()
    const surface = createNativeChatPtySessionOptions({
      agent: 'claude',
      scopeKey: 'pty-1',
      mode: 'live',
      dispatchCommand: dispatch,
      persistSelection: persist
    })!

    const pending = surface.setOption('effort', 'xhigh')
    await vi.waitFor(() => expect(dispatch).toHaveBeenCalled())
    // Why: a model switch during await must win — do not write effort after.
    surface.recordOutgoingCommand('/model sonnet')
    resolveDispatch?.()
    await pending

    // Why: the aborted effort commit must not land under the destination model
    // nor persist there, and must leave the source model untouched.
    const cached = readNativeChatSessionOptionCache('pty-1')
    expect(cached?.valuesByModel.sonnet?.effort).toBeUndefined()
    expect(cached?.valuesByModel.opus?.effort).toMatchObject({
      value: 'high',
      source: 'applied'
    })
    expect(persist).not.toHaveBeenCalledWith(
      expect.objectContaining({ optionId: 'effort', modelId: 'sonnet' })
    )
  })

  it('hands Codex effort changes to the TUI picker', async () => {
    seedNativeChatAppliedSessionOptions('pty-1', 'codex', {
      model: 'gpt-5.5',
      effort: 'high'
    })
    const dispatch = vi.fn()
    const onAgentPicker = vi.fn()
    const surface = createNativeChatPtySessionOptions({
      agent: 'codex',
      scopeKey: 'pty-1',
      initialModels: [
        { id: 'gpt-5.5', label: 'GPT-5.5', options: [codexEffortFromChoices()] },
        { id: 'gpt-5.6-sol', label: 'GPT-5.6 Sol', options: [codexEffortFromChoices()] }
      ],
      mode: 'live',
      dispatchCommand: dispatch,
      onAgentPicker
    })!
    expect(surface.getSnapshot().find(({ id }) => id === 'effort')?.action).toMatchObject({
      type: 'agent-picker'
    })

    const result = await surface.invokeAction('effort')
    expect(dispatch).toHaveBeenCalledWith('/model', { delivery: 'type' })
    expect(onAgentPicker).toHaveBeenCalledOnce()
    expect(result.snapshot).toHaveLength(1)
    expect(result.snapshot[0]).toMatchObject({ valueSource: 'unknown' })
  })

  it('applies agent-picker options by restart when the surface owns the session', async () => {
    const restartSession = vi.fn()
    const surface = createNativeChatPtySessionOptions({
      agent: 'codex',
      scopeKey: 'room:codex',
      initialModels: [
        { id: 'gpt-5.6-sol', label: 'GPT-5.6 Sol', options: [codexEffortFromChoices()] }
      ],
      mode: 'live',
      reportedValues: { model: 'gpt-5.6-sol', effort: 'high' },
      dispatchCommand: vi.fn(),
      restartSession,
      restartAgentPickerOptions: true
    })!

    expect(surface.getSnapshot().find(({ id }) => id === 'effort')?.action).toBeUndefined()
    await surface.setOption('effort', 'medium')
    expect(restartSession).toHaveBeenCalledWith({ model: 'gpt-5.6-sol', effort: 'medium' })
  })

  it('tracks typed effort commands and downgrades typed toggles', () => {
    seedNativeChatAppliedSessionOptions('pty-1', 'claude', {
      model: 'opus',
      effort: 'xhigh'
    })
    const persist = vi.fn()
    const surface = createNativeChatPtySessionOptions({
      agent: 'claude',
      scopeKey: 'pty-1',
      mode: 'live',
      dispatchCommand: vi.fn(),
      persistSelection: persist
    })!
    surface.recordOutgoingCommand('/effort high')
    expect(surface.getSnapshot().find(({ id }) => id === 'effort')).toMatchObject({
      valueSource: 'dispatched',
      kind: { currentValue: 'high' }
    })
    persist.mockClear()
    surface.recordOutgoingCommand('/fast on')
    expect(surface.getSnapshot().find(({ id }) => id === 'fastMode')).toMatchObject({
      valueSource: 'dispatched',
      kind: { currentValue: true }
    })
    expect(persist).not.toHaveBeenCalled()
    surface.recordOutgoingCommand('/fast')
    expect(surface.getSnapshot().find(({ id }) => id === 'fastMode')).toMatchObject({
      valueSource: 'unknown'
    })
  })

  it('switches to the terminal and drops stale truth for a typed picker command', () => {
    seedNativeChatAppliedSessionOptions('pty-1', 'claude', {
      model: 'opus',
      effort: 'xhigh'
    })
    const onAgentPicker = vi.fn()
    const surface = createNativeChatPtySessionOptions({
      agent: 'claude',
      scopeKey: 'pty-1',
      mode: 'live',
      dispatchCommand: vi.fn(),
      onAgentPicker
    })!

    surface.recordOutgoingCommand('/model')

    expect(onAgentPicker).toHaveBeenCalledOnce()
    expect(surface.getSnapshot()).toHaveLength(1)
    expect(surface.getSnapshot()[0]).toMatchObject({ valueSource: 'unknown' })
  })

  it('passes an unknown persisted model through as a literal choice', () => {
    seedNativeChatAppliedSessionOptions('pty-1', 'claude', {
      model: 'future-model'
    })
    const surface = createNativeChatPtySessionOptions({
      agent: 'claude',
      scopeKey: 'pty-1',
      mode: 'live',
      dispatchCommand: vi.fn()
    })!
    const model = surface.getSnapshot()[0]
    expect(model.kind).toMatchObject({
      currentValue: 'future-model',
      choices: expect.arrayContaining([{ value: 'future-model', label: 'future-model' }])
    })
  })

  it('keeps a tracked alias selectable when the host catalog omits it', async () => {
    seedNativeChatAppliedSessionOptions('pty-1', 'claude', {
      model: 'opus',
      effort: 'xhigh'
    })
    const dispatch = vi.fn()
    const surface = createNativeChatPtySessionOptions({
      agent: 'claude',
      scopeKey: 'pty-1',
      // Why: current CLIs list `opus[1m]` and no plain `opus`.
      initialModels: [
        { id: 'opus[1m]', label: 'Opus (1M context)', options: [] },
        { id: 'sonnet', label: 'Sonnet', options: [] }
      ],
      mode: 'live',
      dispatchCommand: dispatch
    })!

    expect(surface.getSnapshot()[0].kind).toMatchObject({
      currentValue: 'opus',
      choices: expect.arrayContaining([
        { value: 'opus', label: 'Opus', description: expect.any(String) }
      ])
    })
    expect(surface.getSnapshot().find(({ id }) => id === 'effort')).toMatchObject({
      settable: true,
      kind: { currentValue: 'xhigh' }
    })

    await surface.setOption('effort', 'high')

    expect(dispatch).toHaveBeenCalledWith('/effort high')
  })

  it('drops the reconciled row once the tracked model moves onto the host catalog', async () => {
    seedNativeChatAppliedSessionOptions('pty-1', 'claude', { model: 'opus' })
    const surface = createNativeChatPtySessionOptions({
      agent: 'claude',
      scopeKey: 'pty-1',
      initialModels: [{ id: 'opus[1m]', label: 'Opus (1M context)', options: [] }],
      mode: 'live',
      dispatchCommand: vi.fn()
    })!

    await surface.setOption('model', 'opus[1m]')

    expect(surface.getSnapshot()[0].kind).toMatchObject({
      currentValue: 'opus[1m]',
      choices: [{ value: 'opus[1m]', label: 'Opus (1M context)' }]
    })
  })

  it('recomposes Cursor model slugs for live option changes', async () => {
    seedNativeChatAppliedSessionOptions('pty-1', 'cursor', {
      model: 'gpt-5.3-codex',
      effort: 'medium',
      fastMode: true
    })
    const dispatch = vi.fn()
    const surface = createNativeChatPtySessionOptions({
      agent: 'cursor',
      scopeKey: 'pty-1',
      mode: 'live',
      dispatchCommand: dispatch
    })!
    expect(surface.getSnapshot().find(({ id }) => id === 'effort')?.settable).toBe(true)

    await surface.setOption('effort', 'high')

    expect(dispatch).toHaveBeenCalledWith('/model gpt-5.3-codex-high-fast')
    expect(surface.getSnapshot().find(({ id }) => id === 'effort')).toMatchObject({
      valueSource: 'dispatched',
      kind: { currentValue: 'high' }
    })
  })
})
