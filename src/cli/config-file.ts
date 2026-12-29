/** Load a complete, explicitly scoped CLI credential tuple or fail closed. */
import {
  closeSync,
  constants,
  fstatSync,
  openSync,
  readFileSync,
} from 'node:fs';
import { DuolingoAuthError } from '../client/errors.js';
import { homedir } from 'node:os';
import { join } from 'node:path';

export function defaultConfigFilePath(): string {
  return join(homedir(), '.config', 'duolingo', 'config');
}

function warn(message: string): void {
  process.stderr.write(`[duolingo] Warning: ${message}\n`);
}

/** The only keys the CLI reads from the config file. */
const KNOWN_KEYS = new Set([
  'DUOLINGO_USERNAME',
  'DUOLINGO_JWT',
  'DUOLINGO_REGION',
]);

function invalidConfig() {
  return new DuolingoAuthError(
    'Invalid or conflicting config. Set DUOLINGO_REGION, DUOLINGO_USERNAME and DUOLINGO_JWT together.',
  );
}

function readConfig(path: string) {
  let fd: number;
  try {
    fd = openSync(
      path,
      constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
    );
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw new DuolingoAuthError('Cannot open config file.');
  }
  try {
    const stat = fstatSync(fd);
    if (
      !stat.isFile() ||
      (process.platform !== 'win32' &&
        (stat.uid !== process.getuid?.() || (stat.mode & 0o077) !== 0))
    )
      throw invalidConfig();
    return readFileSync(fd, 'utf8');
  } finally {
    closeSync(fd);
  }
}

export function loadConfigFile(path = defaultConfigFilePath()): void {
  const content = readConfig(path);
  if (content === undefined) return;
  const entries = new Map<string, string>();
  for (const raw of content.split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;

    const eq = line.indexOf('=');
    if (eq < 1) continue;

    const key = line.slice(0, eq).trim();
    const value = line.slice(eq + 1).trim();

    if (!KNOWN_KEYS.has(key)) {
      warn(`ignoring unknown key ${key} in config file ${path}.`);
    } else {
      if (entries.has(key) || !value) throw invalidConfig();
      entries.set(key, value);
    }
  }
  const envKeys = [...KNOWN_KEYS].filter((key) =>
    Object.hasOwn(process.env, key),
  );
  if (!entries.size && !envKeys.length) return;
  const region = entries.get('DUOLINGO_REGION');
  if (
    entries.size !== KNOWN_KEYS.size ||
    (region !== 'global' && region !== 'cn')
  )
    throw invalidConfig();
  if (envKeys.length) {
    if (
      process.env.DUOLINGO_REGION !== region ||
      !process.env.DUOLINGO_USERNAME?.trim() ||
      !process.env.DUOLINGO_JWT?.trim()
    )
      throw invalidConfig();
    return;
  }
  for (const [key, value] of entries) process.env[key] = value;
}
