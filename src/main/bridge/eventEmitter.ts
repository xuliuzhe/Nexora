import { BrowserWindow } from 'electron'

/** Push event from main process to all renderer windows */
export function emitToRenderer(channel: string, data: unknown): void {
  try {
    const windows = BrowserWindow.getAllWindows()
    for (const win of windows) {
      if (!win.isDestroyed()) {
        win.webContents.send(channel, data)
      }
    }
  } catch {
    // Not in Electron environment (tests, etc.)
  }
}
