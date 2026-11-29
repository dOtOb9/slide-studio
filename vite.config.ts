import { defineConfig } from 'vitest/config';
import { loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

const KEEP_RAW_CSS_FOR_POLICY_TESTS_WHILE_NORMAL_CSS_IMPORTS_STAY_EMPTY = /\.css\?raw$/;

const PORT_THAT_TAURI_DEV_URL_EXPECTS = 5173;

const KEEP_TAURI_CLI_OUTPUT_VISIBLE_IN_SAME_TERMINAL = false;

const RUST_SIDE_REBUILT_BY_TAURI_NOT_BY_VITE = '**/src-tauri/**';

const ENV_PREFIX_TAURI_SETS_FOR_BEFORE_DEV_COMMAND = 'TAURI_ENV_';

export default defineConfig(({ mode }) => {
  const startedByTauriWhichWaitsOnFixedDevUrl = Boolean(
    loadEnv(mode, '.', ENV_PREFIX_TAURI_SETS_FOR_BEFORE_DEV_COMMAND).TAURI_ENV_PLATFORM,
  );
  return {
    plugins: [react()],
    clearScreen: KEEP_TAURI_CLI_OUTPUT_VISIBLE_IN_SAME_TERMINAL,
    server: {
      port: PORT_THAT_TAURI_DEV_URL_EXPECTS,
      strictPort: startedByTauriWhichWaitsOnFixedDevUrl,
      watch: { ignored: [RUST_SIDE_REBUILT_BY_TAURI_NOT_BY_VITE] },
    },
    test: {
      environment: 'jsdom',
      css: { include: [KEEP_RAW_CSS_FOR_POLICY_TESTS_WHILE_NORMAL_CSS_IMPORTS_STAY_EMPTY] },
    },
  };
});
