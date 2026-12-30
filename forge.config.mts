import fs from 'node:fs';
import path from 'node:path';
import type { ForgeConfig } from '@electron-forge/shared-types';
import { MakerSquirrel } from '@electron-forge/maker-squirrel';
import { MakerZIP } from '@electron-forge/maker-zip';
import { MakerDeb } from '@electron-forge/maker-deb';
import { MakerRpm } from '@electron-forge/maker-rpm';
import { VitePlugin } from '@electron-forge/plugin-vite';
import { FusesPlugin } from '@electron-forge/plugin-fuses';
import { FuseV1Options, FuseVersion } from '@electron/fuses';

const config: ForgeConfig = {
  packagerConfig: {
    // Native speech files must sit outside the asar archive to be loadable.
    icon: 'assets/icon', // Forge adds .ico on Windows
    asar: { unpack: '**/node_modules/sherpa-onnx-*/**' },
    // The speech model travels inside the app: users download nothing extra.
    extraResource: [
      'models/zipformer-en',
      'models/punct-en',
      'models/diarize-segmentation',
      'models/diarize-embedding',
      'models/llm-engine',
    ],
  },
  rebuildConfig: {},
  hooks: {
    // The Vite plugin packs only its own build output, so the external native
    // speech packages are copied into the package by hand.
    packageAfterCopy: async (_config, buildPath) => {
      for (const name of ['sherpa-onnx-node', 'sherpa-onnx-win-x64']) {
        fs.cpSync(
          path.join(__dirname, 'node_modules', name),
          path.join(buildPath, 'node_modules', name),
          { recursive: true },
        );
      }
    },
  },
  makers: [
    new MakerSquirrel({ setupIcon: 'assets/icon.ico' }),
    new MakerZIP({}, ['darwin']),
    new MakerRpm({}),
    new MakerDeb({}),
  ],
  plugins: [
    new VitePlugin({
      // `build` can specify multiple entry builds, which can be Main process, Preload scripts, Worker process, etc.
      // If you are familiar with Vite configuration, it will look really familiar.
      build: [
        {
          // `entry` is just an alias for `build.lib.entry` in the corresponding file of `config`.
          entry: 'src/main.ts',
          config: 'vite.main.config.mts',
          target: 'main',
        },
        {
          // Speech worker, started by the main process as a utilityProcess.
          entry: 'src/asr-worker.ts',
          config: 'vite.main.config.mts',
          target: 'main',
        },
        {
          entry: 'src/asr-live-worker.ts',
          config: 'vite.main.config.mts',
          target: 'main',
        },
        {
          // Voice-separation worker (speaker names after a call).
          entry: 'src/diarize-worker.ts',
          config: 'vite.main.config.mts',
          target: 'main',
        },
        {
          // Optional bigger model over a saved call.
          entry: 'src/better-worker.ts',
          config: 'vite.main.config.mts',
          target: 'main',
        },
        {
          // Optional bigger model over each live caption line.
          entry: 'src/live-fix-worker.ts',
          config: 'vite.main.config.mts',
          target: 'main',
        },
        {
          entry: 'src/preload.ts',
          config: 'vite.preload.config.mts',
          target: 'preload',
        },
      ],
      renderer: [
        {
          name: 'main_window',
          config: 'vite.renderer.config.mts',
        },
      ],
    }),
    // Fuses are used to enable/disable various Electron functionality
    // at package time, before code signing the application
    new FusesPlugin({
      version: FuseVersion.V1,
      [FuseV1Options.RunAsNode]: false,
      [FuseV1Options.EnableCookieEncryption]: true,
      [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
      [FuseV1Options.EnableNodeCliInspectArguments]: false,
      [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: true,
      [FuseV1Options.OnlyLoadAppFromAsar]: true,
    }),
  ],
};

export default config;
