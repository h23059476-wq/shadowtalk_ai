// BRIDGE-DEPLOY ONLY — do not commit, do not use for CI.
// Wraps the canonical vite.config.ts and disables Vite's post-render gzip
// size report. That report compresses every chunk in memory at exactly the
// phase where a 4 GB sandbox OOM-killed the build (transform completed,
// render/exit died). Output bytes are IDENTICAL to the standard build; only
// the size-report pass is skipped. GitHub Actions (6 GB heap) keeps using
// vite.config.ts unchanged.
import { defineConfig, type UserConfig } from 'vite';
import base from './vite.config';

export default defineConfig(async ({ mode, command }): Promise<UserConfig> => {
  const factory = base as unknown as (env: {
    mode: string;
    command: string;
    isSsrBuild?: boolean;
    isPreview?: boolean;
  }) => UserConfig | Promise<UserConfig>;
  const cfg = await factory({ mode, command, isSsrBuild: false, isPreview: false });
  cfg.build = { ...cfg.build, reportCompressedSize: false };
  return cfg;
});
