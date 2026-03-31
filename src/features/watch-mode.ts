import chokidar from 'chokidar';

type RunFn = () => Promise<void>;

export function startWatchMode(inputPath: string, runFn: RunFn): void {
  console.warn(`[watch] Watching ${inputPath} for changes...`);

  const watcher = chokidar.watch(inputPath, {
    persistent: true,
    ignoreInitial: true,
    awaitWriteFinish: { stabilityThreshold: 300, pollInterval: 100 },
  });

  let running = false;

  const trigger = async (event: string, path: string): Promise<void> => {
    if (running) return;
    console.warn(`[watch] ${event}: ${path} — re-running tests...`);
    running = true;
    try {
      await runFn();
    } finally {
      running = false;
    }
  };

  watcher.on('change', (path) => {
    void trigger('change', path);
  });
  watcher.on('add', (path) => {
    void trigger('add', path);
  });

  process.on('SIGINT', () => {
    void watcher.close().then(() => process.exit(0));
  });
}
