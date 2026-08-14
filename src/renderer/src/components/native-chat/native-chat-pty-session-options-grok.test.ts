import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mergeDiscoveredAuthoritativeModels } from '../../../../shared/agent-session-option-catalog'
import { GROK_SESSION_OPTION_CATALOG } from '../../../../shared/agent-session-option-catalog-grok'
import {
  resolveNativeChatSessionOptionDefaults,
  updateNativeChatSessionOptionDefaults
} from '../../../../shared/native-chat-session-option-defaults'
import type { PersistedNativeChatSessionOptions } from '../../../../shared/native-chat-session-options'
import { clearNativeChatSessionOptionCacheForTests } from './native-chat-session-option-cache'
import { createNativeChatPtySessionOptions } from './native-chat-pty-session-options'

describe('native chat PTY session options — grok', () => {
  beforeEach(() => clearNativeChatSessionOptionCacheForTests())

  it('names grok’s CLI default on load and still applies the rows it draws', async () => {
    const dispatch = vi.fn()
    const surface = createNativeChatPtySessionOptions({
      agent: 'grok',
      scopeKey: 'pty-1',
      mode: 'live',
      dispatchCommand: dispatch
    })!
    // Nothing tracked means no `-m` was emitted, so grok is on its own default.
    expect(surface.getSnapshot()[0]).toMatchObject({
      id: 'model',
      valueSource: 'default',
      kind: { currentValue: 'grok-4.5' }
    })

    // Regression: the effort row hangs off that default model, so resolving the apply
    // from the tracked model alone threw `Unknown session option: effort` on click.
    await surface.setOption('effort', 'low')

    expect(dispatch).toHaveBeenCalledWith('/effort low')
    expect(surface.getSnapshot().find(({ id }) => id === 'effort')).toMatchObject({
      valueSource: 'dispatched',
      kind: { currentValue: 'low' }
    })
  })

  it('does not adopt grok’s unprobed seed default as a persisted launch model', async () => {
    // Regression: setting an option under the CLI default wrote `model` into settings,
    // so every later grok launch app-wide emitted `-m grok-4.5` — on an account without
    // that model, a fatal launch the user never opted into. No discovery has run here,
    // so `grok-4.5` is still only the seed's guess.
    let persisted: PersistedNativeChatSessionOptions = {}
    const surface = createNativeChatPtySessionOptions({
      agent: 'grok',
      scopeKey: 'pty-1',
      mode: 'live',
      dispatchCommand: vi.fn(),
      persistSelection: ({ modelId, optionId, value, adoptModelAsLaunchDefault }) => {
        persisted = updateNativeChatSessionOptionDefaults({
          persisted,
          agent: 'grok',
          modelId,
          optionId,
          value,
          adoptModelAsLaunchDefault
        })
      }
    })!

    await surface.setOption('effort', 'low')

    expect(persisted.grok?.model).toBeUndefined()
    // The scoped value is still remembered for a later explicit pick of that model.
    expect(persisted.grok?.valuesByModel?.['grok-4.5']?.effort).toBe('low')
    expect(resolveNativeChatSessionOptionDefaults(persisted, 'grok')).toBeUndefined()

    // A model the user actually picks still becomes the launch default.
    await surface.setOption('model', 'grok-4.5')
    expect(persisted.grok?.model).toBe('grok-4.5')
  })

  it('commits an effort grok accepted even when discovery lands mid-dispatch', async () => {
    // Regression: the staleness guard resolved through the model list, so a probe
    // settling mid-dispatch moved which row is `isDefault` and looked like a model
    // switch — discarding a value the agent had already applied.
    let release = (): void => {}
    let markDispatched = (): void => {}
    const dispatched = new Promise<void>((resolve) => {
      markDispatched = resolve
    })
    const surface = createNativeChatPtySessionOptions({
      agent: 'grok',
      scopeKey: 'pty-1',
      mode: 'live',
      dispatchCommand: vi.fn(
        () =>
          new Promise<void>((resolve) => {
            release = () => resolve()
            markDispatched()
          })
      )
    })!

    const pending = surface.setOption('effort', 'low')
    await dispatched
    surface.replaceModels(
      mergeDiscoveredAuthoritativeModels(GROK_SESSION_OPTION_CATALOG.models, [
        { id: 'grok-4.5', label: 'Grok 4.5', options: [] },
        { id: 'grok-5', label: 'Grok 5', isDefault: true, options: [] }
      ])
    )
    release()
    await pending

    expect(surface.getSnapshot().find(({ id }) => id === 'effort')).toMatchObject({
      valueSource: 'dispatched',
      kind: { currentValue: 'low' }
    })
  })

  it('files a dispatched effort under the default the probe reported, not the seed guess', async () => {
    // With nothing tracked the session launched without `-m`, so it is running whatever
    // grok defaults to — a fact only `grok models` knows. The pre-dispatch id is the
    // seed's guess; committing under it would file the value against a model that was
    // never running and blank the pill the user just set.
    const persistSelection = vi.fn()
    let release = (): void => {}
    let markDispatched = (): void => {}
    const dispatched = new Promise<void>((resolve) => {
      markDispatched = resolve
    })
    const surface = createNativeChatPtySessionOptions({
      agent: 'grok',
      scopeKey: 'pty-1',
      mode: 'live',
      persistSelection,
      dispatchCommand: vi.fn(
        () =>
          new Promise<void>((resolve) => {
            release = () => resolve()
            markDispatched()
          })
      )
    })!

    const pending = surface.setOption('effort', 'low')
    await dispatched
    surface.replaceModels(
      mergeDiscoveredAuthoritativeModels(GROK_SESSION_OPTION_CATALOG.models, [
        { id: 'grok-5', label: 'Grok 5', isDefault: true, options: [] },
        { id: 'grok-build', label: 'Grok Build', options: [] }
      ])
    )
    release()
    await pending

    expect(persistSelection).toHaveBeenCalledWith(
      expect.objectContaining({ modelId: 'grok-5', optionId: 'effort', value: 'low' })
    )
    // A tracked model is returned verbatim by the resolver, so this re-resolution can
    // only ever move an untracked, never-selected id — never one the user picked. The
    // probe that landed mid-dispatch also confirmed grok-5, so it is safe to adopt.
    expect(persistSelection).toHaveBeenCalledWith(
      expect.objectContaining({ adoptModelAsLaunchDefault: true })
    )
  })

  it('carries an effort set under a probe-confirmed default into later launches', async () => {
    // Regression: the value persisted under the model id while `model` stayed unset, so
    // resolveNativeChatSessionOptionDefaults bailed and every new grok tab reverted to
    // the catalog default — the setting silently never survived a relaunch.
    let persisted: PersistedNativeChatSessionOptions = {}
    const surface = createNativeChatPtySessionOptions({
      agent: 'grok',
      scopeKey: 'pty-1',
      mode: 'live',
      initialModels: mergeDiscoveredAuthoritativeModels(GROK_SESSION_OPTION_CATALOG.models, [
        { id: 'grok-4.5', label: 'Grok 4.5', isDefault: true, options: [] }
      ]),
      dispatchCommand: vi.fn(),
      persistSelection: ({ modelId, optionId, value, adoptModelAsLaunchDefault }) => {
        persisted = updateNativeChatSessionOptionDefaults({
          persisted,
          agent: 'grok',
          modelId,
          optionId,
          value,
          adoptModelAsLaunchDefault
        })
      }
    })!

    await surface.setOption('effort', 'low')

    expect(persisted.grok?.model).toBe('grok-4.5')
    expect(resolveNativeChatSessionOptionDefaults(persisted, 'grok')).toMatchObject({
      model: 'grok-4.5',
      effort: 'low'
    })
  })
})
