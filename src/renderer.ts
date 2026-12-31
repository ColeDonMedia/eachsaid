// Window page: starts the recording screen, or the subtitle bar when the page
// is opened as the bar (#bar), when the preload bridge is present.
// Fonts are bundled from node_modules (no network): see DESIGN.md, Type.
import '@fontsource/crimson-pro/400.css';
import '@fontsource/crimson-pro/400-italic.css';
import '@fontsource/crimson-pro/600.css';
import '@fontsource/cormorant-garamond/600.css';
import './index.css';
import { startScreens } from './screens-ui';
import { startRecorderUi, type RecorderBridge } from './recorder-ui';
import { startBar } from './bar-ui';
import { startSettingsUi, type SettingsBridge } from './settings-ui';
import { startSttSettings, type SttBridge } from './cloud-stt-ui';
import { startBetterSettings, type BetterBridge } from './better-ui';
import { startCloudSettings, type CloudSettingsBridge } from './cloud-ui';
import {
  startLibraryUi,
  type AnalysisBridge,
  type LibraryBridge,
} from './library-ui';
import type { SpeakersBridge } from './speakers-ui';
import {
  startLocalSummarySettings,
  type LocalSummaryBridge,
} from './local-summary-ui';
import { setupVoicesUi } from './voices-ui';

const w = window as unknown as {
  recorder?: RecorderBridge;
  captions?: Parameters<typeof startBar>[0];
  library?: LibraryBridge;
  speakers?: SpeakersBridge;
  localSummary?: LocalSummaryBridge;
  settings?: SettingsBridge;
  stt?: SttBridge;
  better?: BetterBridge;
  analysis?: AnalysisBridge & CloudSettingsBridge;
};
if (location.hash === '#bar') {
  if (w.captions) startBar(w.captions);
} else if (w.recorder) {
  startScreens();
  // The list is set up further down; a saved call is added to it once it is.
  let library: ReturnType<typeof startLibraryUi> | undefined;
  void startRecorderUi(
    w.recorder,
    async () => (await w.settings?.get())?.micDeviceId ?? null,
    () => library?.then((list) => list.reload()),
  );
  if (w.settings) void startSettingsUi(w.settings);
  if (w.analysis) void startCloudSettings(w.analysis);
  if (w.stt) void startSttSettings(w.stt);
  if (w.speakers) setupVoicesUi(w.speakers);
  if (w.library)
    library = startLibraryUi(
      w.library,
      w.analysis,
      w.speakers,
      w.stt,
      w.localSummary,
      w.better,
      w.settings,
    );
  if (w.localSummary) void startLocalSummarySettings(w.localSummary);
  if (w.better) void startBetterSettings(w.better);
}
