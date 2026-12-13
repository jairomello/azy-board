export interface SetupOptions {
  args: string[]
  notificationsEnabled: boolean
}

/**
 * Interpreta as flags do setup sem confundir argumentos posicionais.
 * Precedência: `--notifications`/`--no-notifications` → AZYBOARD_NOTIFICATIONS_ENABLED → false.
 */
export function parseSetupOptions(rawArgs: readonly string[], env: NodeJS.ProcessEnv = process.env): SetupOptions {
  const notificationsArg = rawArgs.find(arg => arg === '--notifications' || arg === '--no-notifications')
  const args = rawArgs.filter(arg => !arg.startsWith('--'))
  const envEnabled = ['1', 'true', 'yes', 'on'].includes((env.AZYBOARD_NOTIFICATIONS_ENABLED ?? '').toLowerCase())
  return {
    args,
    notificationsEnabled: notificationsArg ? notificationsArg === '--notifications' : envEnabled,
  }
}
