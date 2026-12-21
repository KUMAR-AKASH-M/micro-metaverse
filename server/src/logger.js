// server/src/logger.js
// Lightweight structured JSON logger with level filtering.

const LEVELS = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
  silent: 100,
};

function createLogger(levelName = process.env.LOG_LEVEL || 'info') {
  const normalized = String(levelName).trim().toLowerCase();
  const minLevel = LEVELS[normalized] ?? LEVELS.info;

  function emit(level, event, meta) {
    if ((LEVELS[level] ?? LEVELS.info) < minLevel) return;
    const entry = {
      ts: new Date().toISOString(),
      level,
      event,
      ...(meta && typeof meta === 'object' ? meta : {}),
    };
    const line = `${JSON.stringify(entry)}\n`;
    if (level === 'error') {
      process.stderr.write(line);
    } else {
      process.stdout.write(line);
    }
  }

  return {
    debug: (event, meta) => emit('debug', event, meta),
    info: (event, meta) => emit('info', event, meta),
    warn: (event, meta) => emit('warn', event, meta),
    error: (event, meta) => emit('error', event, meta),
  };
}

module.exports = { createLogger, LEVELS };
