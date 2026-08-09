import type { GlobalSettings } from '../../../../shared/global-settings-types'
import { SearchableSetting } from './SearchableSetting'
import { SettingsSwitchRow } from './SettingsFormControls'
import { translate } from '@/i18n/i18n'

type BrowserLinkSidePaneSettingProps = {
  settings: Pick<GlobalSettings, 'openLinksInApp' | 'openLinksInSidePane'>
  updateSettings: (updates: Partial<GlobalSettings>) => void
}

export function BrowserLinkSidePaneSetting({
  settings,
  updateSettings
}: BrowserLinkSidePaneSettingProps): React.JSX.Element {
  const title = translate('auto.components.settings.BrowserPane.7f3c1a9e5d', 'Open Links Beside')
  const description = translate(
    'auto.components.settings.BrowserPane.2b8d4f6c01',
    'Open in-app links in the pane beside the one you clicked from, splitting to the right when there is no pane there yet. Off opens another tab in the current pane.'
  )

  return (
    <SearchableSetting
      title={title}
      description={description}
      keywords={['browser', 'links', 'routing', 'pane', 'split', 'side', 'beside', 'tab']}
    >
      {/* Nested under Link Routing: only meaningful once links open in Orca. */}
      <div className="ml-4 border-l border-border pl-4">
        <SettingsSwitchRow
          label={title}
          description={description}
          checked={settings.openLinksInSidePane === true}
          onChange={() =>
            updateSettings({ openLinksInSidePane: settings.openLinksInSidePane !== true })
          }
        />
      </div>
    </SearchableSetting>
  )
}
