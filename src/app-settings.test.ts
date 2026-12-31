// Tests for the app's saved choices: which microphone and which folder to use.
// Defaults must work with no file at all, and damage must never stop the app.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { acknowledgeConsent, consentNeeded } from './consent';
import {
  readAppSettings,
  saveAppSettings,
  restartNeeded,
  defaultCallsFolder,
  usableCallsFolder,
  folderChange,
  nextCallsFolder,
  purgeDays,
  autoDeleteCountable,
} from './app-settings';

let base: string;
let file: string;
beforeEach(() => {
  base = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-set-'));
  file = path.join(base, 'settings.json');
});
afterEach(() => {
  fs.rmSync(base, { recursive: true, force: true });
});

describe('purgeDays', () => {
  const chosen = path.resolve('chosen');
  const fallback = path.resolve('default');
  const saved = { callsFolder: chosen, autoDeleteDays: 30 };
  it('cleans the folder that was agreed to', () => {
    expect(purgeDays(saved, chosen, fallback)).toBe(30);
    const unset = { callsFolder: null, autoDeleteDays: 30 };
    expect(purgeDays(unset, fallback, fallback)).toBe(30);
  });
  it('deletes nothing when the chosen folder is missing and the default is in use', () => {
    expect(purgeDays(saved, fallback, fallback)).toBeNull();
  });
});

describe('autoDeleteCountable', () => {
  it('is false when the chosen folder cannot be read', () => {
    const missing = path.join(os.devNull, 'gone');
    expect(autoDeleteCountable(missing)).toBe(false);
  });
  it('is true with no chosen folder or a usable one', () => {
    expect(autoDeleteCountable(null)).toBe(true);
    expect(autoDeleteCountable(os.tmpdir())).toBe(true);
    expect(autoDeleteCountable(path.join(os.devNull, 'gone'), 'x')).toBe(true);
  });
});

describe('app settings', () => {
  it('does not remember voices until asked to', () => {
    const file = path.join(os.tmpdir(), 'ct-no-such-settings.json');
    expect(readAppSettings(file).rememberVoices).toBe(false);
  });

  it('hides the window from screen sharing unless that was switched off', () => {
    expect(readAppSettings(file).hideFromSharing).toBe(true);
    for (const odd of ['no', 0, null]) {
      fs.writeFileSync(file, JSON.stringify({ hideFromSharing: odd }));
      expect(readAppSettings(file).hideFromSharing).toBe(true);
    }
    saveAppSettings(file, { hideFromSharing: false });
    expect(readAppSettings(file).hideFromSharing).toBe(false);

    expect(readAppSettings(file).fixCaptions).toBe(false);
    saveAppSettings(file, { fixCaptions: true });
    expect(readAppSettings(file).fixCaptions).toBe(true);
  });

  it('plays saved calls clearer unless that was switched off', () => {
    expect(readAppSettings(file).clearerPlayback).toBe(true);
    saveAppSettings(file, { clearerPlayback: false });
    expect(readAppSettings(file).clearerPlayback).toBe(false);
  });

  it('keeps calls out of Documents by default, which OneDrive syncs', () => {
    expect(defaultCallsFolder(base)).toBe(path.join(base, 'EachSaid', 'Calls'));
  });

  it('has working defaults when there is no file', () => {
    expect(readAppSettings(file)).toEqual({
      callsFolder: null,
      micDeviceId: null,
      barSize: 'normal',
      barTheme: 'dark',
      autoDeleteDays: null,
      corrections: [],
      rememberVoices: false,
      summaryModel: null,
      betterModel: null,
      fixCaptions: false,
      hideFromSharing: true,
      clearerPlayback: true,
    });
  });

  it('keeps what was saved and merges later changes', () => {
    saveAppSettings(file, { micDeviceId: 'abc123' });
    saveAppSettings(file, { callsFolder: base });
    expect(readAppSettings(file)).toEqual({
      callsFolder: base,
      micDeviceId: 'abc123',
      barSize: 'normal',
      barTheme: 'dark',
      autoDeleteDays: null,
      corrections: [],
      rememberVoices: false,
      summaryModel: null,
      betterModel: null,
      fixCaptions: false,
      hideFromSharing: true,
      clearerPlayback: true,
    });
  });

  it('can go back to the default by saving null', () => {
    saveAppSettings(file, { micDeviceId: 'abc123' });
    saveAppSettings(file, { micDeviceId: null });
    expect(readAppSettings(file).micDeviceId).toBeNull();
  });

  it('does not lose the consent record kept in the same file', () => {
    acknowledgeConsent(file, new Date());
    saveAppSettings(file, { micDeviceId: 'x' });
    expect(consentNeeded(file)).toBe(false);
  });

  it('falls back to defaults when the file is damaged or holds wrong types', () => {
    fs.writeFileSync(file, '{broken');
    expect(readAppSettings(file).callsFolder).toBeNull();
    fs.writeFileSync(file, JSON.stringify({ callsFolder: 5, micDeviceId: {} }));
    expect(readAppSettings(file)).toEqual({
      callsFolder: null,
      micDeviceId: null,
      barSize: 'normal',
      barTheme: 'dark',
      autoDeleteDays: null,
      corrections: [],
      rememberVoices: false,
      summaryModel: null,
      betterModel: null,
      fixCaptions: false,
      hideFromSharing: true,
      clearerPlayback: true,
    });
  });
});

describe('usableCallsFolder', () => {
  it('accepts a real folder it can write to, creating it if needed', () => {
    const made = path.join(base, 'new', 'calls');
    expect(usableCallsFolder(made)).toBe(true);
    expect(fs.existsSync(made)).toBe(true);
  });

  it('refuses relative paths, empty values and non-strings', () => {
    expect(usableCallsFolder('calls')).toBe(false);
    expect(usableCallsFolder('')).toBe(false);
    expect(usableCallsFolder(42)).toBe(false);
    expect(usableCallsFolder(null)).toBe(false);
  });

  it('refuses a path that is a file', () => {
    const f = path.join(base, 'a-file');
    fs.writeFileSync(f, 'x');
    expect(usableCallsFolder(f)).toBe(false);
  });
});

describe('restartNeeded', () => {
  const def = path.join(base0(), 'default');
  function base0() {
    return os.tmpdir();
  }
  it('is false when the saved choice is the folder in use', () => {
    expect(restartNeeded('/a', '/a', def)).toBe(false);
    expect(restartNeeded(null, def, def)).toBe(false);
  });
  it('is true when the saved choice differs from the folder in use', () => {
    expect(restartNeeded('/b', '/a', def)).toBe(true);
  });
  it('is true after going back to the default while another folder is in use', () => {
    expect(restartNeeded(null, '/a', def)).toBe(true);
  });
  it('is never true when a test override fixes the folder', () => {
    expect(restartNeeded('/b', '/a', def, true)).toBe(false);
  });
});

describe('subtitle bar look', () => {
  it('defaults to normal size and light colours', () => {
    const s = readAppSettings(file);
    expect(s.barSize).toBe('normal');
    expect(s.barTheme).toBe('dark');
  });
  it('keeps a saved choice and ignores junk', () => {
    saveAppSettings(file, { barSize: 'huge', barTheme: 'contrast' });
    expect(readAppSettings(file)).toMatchObject({
      barSize: 'huge',
      barTheme: 'contrast',
    });
    fs.writeFileSync(
      file,
      JSON.stringify({ barSize: 'gigantic', barTheme: 7 }),
    );
    expect(readAppSettings(file)).toMatchObject({
      barSize: 'normal',
      barTheme: 'dark',
      autoDeleteDays: null,
      corrections: [],
      rememberVoices: false,
      summaryModel: null,
      betterModel: null,
      fixCaptions: false,
      hideFromSharing: true,
      clearerPlayback: true,
    });
  });
});

describe('auto-delete setting', () => {
  it('is off by default and keeps only whole days of at least 1', () => {
    expect(readAppSettings(file).autoDeleteDays).toBeNull();
    saveAppSettings(file, { autoDeleteDays: 90 });
    expect(readAppSettings(file).autoDeleteDays).toBe(90);
    fs.writeFileSync(file, JSON.stringify({ autoDeleteDays: 0 }));
    expect(readAppSettings(file).autoDeleteDays).toBeNull();
    fs.writeFileSync(file, JSON.stringify({ autoDeleteDays: 'soon' }));
    expect(readAppSettings(file).autoDeleteDays).toBeNull();
    fs.writeFileSync(file, JSON.stringify({ autoDeleteDays: 2.5 }));
    expect(readAppSettings(file).autoDeleteDays).toBeNull();
  });
});

describe('correction list in settings', () => {
  it('keeps the saved pairs and drops anything else', () => {
    saveAppSettings(file, { corrections: [{ from: 'jon', to: 'John' }] });
    expect(readAppSettings(file).corrections).toEqual([
      { from: 'jon', to: 'John' },
    ]);
    fs.writeFileSync(
      file,
      '{"corrections":[{"from":"a"},3,{"from":"b","to":"B"}]}',
    );
    expect(readAppSettings(file).corrections).toEqual([{ from: 'b', to: 'B' }]);
  });
});

describe('choosing another calls folder', () => {
  it('turns automatic delete off, so it never runs on a folder unasked', () => {
    expect(folderChange(null, 'D:\\Backup', 'C:\\Calls')).toEqual({
      callsFolder: 'D:\\Backup',
      autoDeleteDays: null,
    });
    expect(folderChange('D:\\Backup', null, 'C:\\Calls')).toEqual({
      callsFolder: null,
      autoDeleteDays: null,
    });
  });
  it('leaves automatic delete alone when the folder stays the same', () => {
    expect(folderChange(null, 'C:\\Calls', 'C:\\Calls')).toEqual({
      callsFolder: 'C:\\Calls',
    });
    expect(folderChange('D:\\B', 'D:\\B', 'C:\\Calls')).toEqual({
      callsFolder: 'D:\\B',
    });
  });
  it('knows which folder the next start will use', () => {
    expect(nextCallsFolder(null, 'C:\\Calls')).toBe('C:\\Calls');
    expect(nextCallsFolder('D:\\B', 'C:\\Calls')).toBe('D:\\B');
    expect(nextCallsFolder('D:\\B', 'C:\\Calls', 'E:\\T')).toBe('E:\\T');
  });
});

describe('a settings file that cannot be read', () => {
  it('keeps a copy of a damaged one before writing over it', () => {
    fs.writeFileSync(file, '{broken');
    saveAppSettings(file, { barSize: 'large' });
    expect(fs.readFileSync(`${file}.bad`, 'utf8')).toBe('{broken');
    expect(readAppSettings(file).barSize).toBe('large');
  });

  it('writes nothing over one that is only busy for a moment', () => {
    saveAppSettings(file, { micDeviceId: 'mic-1' });
    const spy = vi.spyOn(fs, 'readFileSync').mockImplementation(() => {
      throw Object.assign(new Error('busy'), { code: 'EBUSY' });
    });
    expect(() => saveAppSettings(file, { barSize: 'large' })).toThrow();
    expect(() => acknowledgeConsent(file, new Date())).toThrow();
    spy.mockRestore();
    expect(readAppSettings(file).micDeviceId).toBe('mic-1');
  });
});
