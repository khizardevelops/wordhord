/**
 * Dev-only browser launcher for WXT.
 *
 * Chrome 137+ (including Chrome for Testing 158) ignores `--load-extension`, so the dev
 * browser is started with extension debugging enabled and the unpacked build is loaded
 * through the CDP `Extensions.loadUnpacked` command. WXT's own hot-reload websocket is
 * independent of how the browser was opened, so HMR keeps working.
 */

import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { ExtensionRunner } from 'wxt';

const CFT_ROOT = join(process.cwd(), '.cache', 'browsers', 'chrome');

/** Finds the Chrome for Testing binary installed by `bun run dev:browser`. */
export function findBundledChrome(): string | undefined {
  if (!existsSync(CFT_ROOT)) {
    return undefined;
  }

  for (const version of readdirSync(CFT_ROOT)) {
    const candidates = [
      join(CFT_ROOT, version, 'chrome-linux64', 'chrome'),
      join(CFT_ROOT, version, 'chrome-win64', 'chrome.exe'),
      join(
        CFT_ROOT,
        version,
        'chrome-mac-arm64',
        'Google Chrome for Testing.app',
        'Contents',
        'MacOS',
        'Google Chrome for Testing',
      ),
      join(
        CFT_ROOT,
        version,
        'chrome-mac-x64',
        'Google Chrome for Testing.app',
        'Contents',
        'MacOS',
        'Google Chrome for Testing',
      ),
    ];
    const binary = candidates.find((candidate) => existsSync(candidate));
    if (binary) {
      return binary;
    }
  }
  return undefined;
}

interface DevRunnerOptions {
  binary: string;
  outDir: string;
  profileDir: string;
  port?: number;
}

interface DevToolsVersion {
  webSocketDebuggerUrl?: string;
}

async function waitForDevTools(port: number, attempts = 40): Promise<DevToolsVersion | null> {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (response.ok) {
        return (await response.json()) as DevToolsVersion;
      }
    } catch {
      // Browser still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return null;
}

async function loadUnpackedExtension(port: number, extensionPath: string): Promise<string> {
  const version = await waitForDevTools(port);
  const socketUrl = version?.webSocketDebuggerUrl;
  if (!socketUrl) {
    throw new Error(`Chrome DevTools endpoint never answered on port ${port}`);
  }

  const socket = new WebSocket(socketUrl);
  await new Promise<void>((resolve, reject) => {
    socket.addEventListener('open', () => resolve(), { once: true });
    socket.addEventListener('error', () => reject(new Error('DevTools socket failed')), {
      once: true,
    });
  });

  try {
    const result = (await new Promise((resolve, reject) => {
      const id = 1;
      const timer = setTimeout(() => reject(new Error('Extensions.loadUnpacked timed out')), 10_000);
      socket.addEventListener('message', (event) => {
        const message = JSON.parse(String(event.data)) as {
          id?: number;
          result?: { id?: string };
          error?: { message?: string };
        };
        if (message.id !== id) {
          return;
        }
        clearTimeout(timer);
        if (message.error) {
          reject(new Error(message.error.message ?? 'Extensions.loadUnpacked failed'));
        } else {
          resolve(message.result ?? {});
        }
      });
      socket.send(
        JSON.stringify({ id, method: 'Extensions.loadUnpacked', params: { path: extensionPath } }),
      );
    })) as { id?: string };

    return result.id ?? 'unknown';
  } finally {
    socket.close();
  }
}

export function createDevChromeRunner({
  binary,
  outDir,
  profileDir,
  port = 9229,
}: DevRunnerOptions): ExtensionRunner {
  let child: ChildProcess | null = null;

  return {
    canOpen: async () => true,

    openBrowser: async () => {
      if (child) {
        return;
      }
      mkdirSync(profileDir, { recursive: true });

      child = spawn(
        binary,
        [
          // Required for `Extensions.loadUnpacked`; also relaxes the extension load ban.
          '--enable-unsafe-extension-debugging',
          `--remote-debugging-port=${port}`,
          `--user-data-dir=${profileDir}`,
          '--no-first-run',
          '--no-default-browser-check',
          'about:blank',
        ],
        { stdio: 'ignore' },
      );
      child.on('exit', () => {
        child = null;
      });

      await loadUnpackedExtension(port, outDir);
    },

    closeBrowser: async () => {
      child?.kill();
      child = null;
    },
  };
}
