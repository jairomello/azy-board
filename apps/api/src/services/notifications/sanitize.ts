/** Texto de notificação é sempre apresentado como texto puro; remove tags e controles. */
export function sanitizeNotificationText(value: string): string {
  return value
    .replace(/<[^>]*>/g, ' ')
    // biome-ignore lint/suspicious/noControlCharactersInRegex: controles são exatamente o que se remove
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

export function sanitizeNotificationRecord<T extends { title: string; body: string }>(record: T): T {
  return { ...record, title: sanitizeNotificationText(record.title), body: sanitizeNotificationText(record.body) }
}
