export type LogLevel = 'success' | 'error' | 'warning' | 'info' | 'muted' | 'default';

/**
 * classifyLog — derive log level from message prefix (emoji-based).
 * Ported from legacy sync.html msgColor() so log colors stay consistent.
 */
export function classifyLog(msg: string): LogLevel {
  if (!msg) return 'muted';
  if (msg.startsWith('✅') || msg.startsWith('🎉')) return 'success';
  if (msg.startsWith('❌')) return 'error';
  if (msg.startsWith('⚠️')) return 'warning';
  if (
    msg.startsWith('⏳') ||
    msg.startsWith('→') ||
    msg.startsWith('──') ||
    msg.startsWith('🕐') ||
    msg.startsWith('📋')
  )
    return 'info';
  if (msg.startsWith('─') || msg.startsWith('   ')) return 'muted';
  return 'default';
}

const LEVEL_CLASS: Record<LogLevel, string> = {
  success: 'text-emerald-400',
  error: 'text-red-400',
  warning: 'text-amber-400',
  info: 'text-sky-400',
  muted: 'text-zinc-500',
  default: 'text-zinc-200',
};

export function logLevelToClassName(level: LogLevel): string {
  return LEVEL_CLASS[level];
}
