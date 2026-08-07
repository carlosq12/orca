import { ipcMain } from 'electron'
import type { ClaudeAccountService } from '../claude-accounts/service'

export function registerConsoleCredentialHandlers(claudeAccounts: ClaudeAccountService): void {
  const runtimeAuth = claudeAccounts.getRuntimeAuth()

  ipcMain.handle('console.setCredential', async (_, apiKey: string) => {
    try {
      await runtimeAuth.setConsoleCredential(apiKey)
      return { success: true }
    } catch (error) {
      return { success: false, error: (error as Error).message }
    }
  })

  ipcMain.handle('console.getCredential', async () => {
    try {
      const apiKey = await runtimeAuth.getConsoleCredential()
      return { apiKey }
    } catch (error) {
      return { error: (error as Error).message }
    }
  })

  ipcMain.handle('console.clearCredential', async () => {
    try {
      await runtimeAuth.clearConsoleCredential()
      return { success: true }
    } catch (error) {
      return { success: false, error: (error as Error).message }
    }
  })
}
