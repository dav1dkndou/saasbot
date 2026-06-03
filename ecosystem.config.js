const fs = require('fs');
const path = require('path');

const ROOT_DIR = '/var/www/saasbot';
const ENV_FILE = path.join(ROOT_DIR, '.env');
const LOG_DIR = path.join(ROOT_DIR, 'logs');

function parseEnvLine(line) {
  const trimmed = line.trim();

  if (!trimmed || trimmed.startsWith('#')) {
    return null;
  }

  const separatorIndex = trimmed.indexOf('=');

  if (separatorIndex <= 0) {
    return null;
  }

  const key = trimmed.slice(0, separatorIndex).trim();
  const value = trimmed.slice(separatorIndex + 1).trim();

  if (!key) {
    return null;
  }

  return { key, value };
}

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) {
    return {};
  }

  const content = fs.readFileSync(filePath, 'utf8');
  const lines = content.split('\n');

  return lines.reduce((env, line) => {
    const parsed = parseEnvLine(line);

    if (!parsed) {
      return env;
    }

    env[parsed.key] = parsed.value;
    return env;
  }, {});
}

const fileEnv = loadEnvFile(ENV_FILE);
const runtimeEnv = {
  ...fileEnv,
  NODE_ENV: 'production',
  PORT: 3050,
};

const appConfig = {
  name: 'saasbot',
  script: 'node',
  args: '.next/standalone/server.js',
  cwd: ROOT_DIR,
  instances: 1,
  exec_mode: 'fork',
  env: runtimeEnv,
  env_production: runtimeEnv,
  max_memory_restart: '512M',
  log_date_format: 'YYYY-MM-DD HH:mm:ss',
  error_file: path.join(LOG_DIR, 'error.log'),
  out_file: path.join(LOG_DIR, 'out.log'),
  merge_logs: true,
  autorestart: true,
  watch: false,
};

module.exports = {
  apps: [appConfig],
};
