const isDev = () => process.env.NODE_ENV === 'development';
const isDebug = () => isDev() || process.env.DEBUG_API_LOGS === 'true';

const emitWarn = (...args: unknown[]) => {
  console.warn(...args);
};

const emitError = (...args: unknown[]) => {
  console.error(...args);
};

export const logger = {
  dev: (...args: unknown[]) => {
    if (isDebug()) {
      emitWarn('[DEV]', ...args);
    }
  },

  info: (...args: unknown[]) => {
    if (isDev()) {
      emitWarn('[INFO]', ...args);
    }
  },

  warn: (...args: unknown[]) => {
    emitWarn(...args);
  },

  error: (...args: unknown[]) => {
    emitError(...args);
  },

  debug: (...args: unknown[]) => {
    if (process.env.DEBUG_API_LOGS === 'true') {
      emitWarn('[DEBUG]', ...args);
    }
  },
};
