import { describe, expect, it } from 'vitest';

const files = import.meta.glob<string>(['/src-tauri/tauri.conf.json', '/src-tauri/Cargo.toml'], { query: '?raw', import: 'default', eager: true });

const config = JSON.parse(files['/src-tauri/tauri.conf.json']) as {
  productName: string;
  mainBinaryName?: string;
  identifier: string;
  plugins: { updater: { endpoints: string[]; pubkey: string } };
  bundle: { publisher: string; targets: string[]; windows: { nsis: { installMode: string } } };
};

describe('配った後に変えると、前に入れた版を見つけられず、更新や入れ先が壊れる設定', () => {
  it('発行元と製品名（前の入れ先を覚えるレジストリのキー Software\\発行元\\製品名 と、入れ先のフォルダになる）', () => {
    expect(config.bundle.publisher).toBe('dOtOb9');
    expect(config.productName).toBe('Slide Studio');
  });

  it('identifier（アプリのデータの置き場所になる）', () => {
    expect(config.identifier).toBe('io.github.dotob9.slide-studio');
  });

  it('更新先の URL と公開鍵（配った版はこの2つでしか新しい版を受け取れない）', () => {
    expect(config.plugins.updater.endpoints).toEqual(['https://github.com/dOtOb9/slide-studio/releases/latest/download/latest.json']);
    expect(atob(config.plugins.updater.pubkey)).toContain('minisign public key: 52D5F85DFFA3DB52');
  });

  it('管理者権限の要らない NSIS だけ（入れ先と更新の経路が変わらないように）', () => {
    expect(config.bundle.targets).toEqual(['nsis']);
    expect(config.bundle.windows.nsis.installMode).toBe('currentUser');
  });

  it('実行ファイルは Cargo のパッケージ名の slide-studio.exe（開いているアプリを探す名前と、ショートカットの行き先になる）', () => {
    expect(config.mainBinaryName).toBeUndefined();
    expect(files['/src-tauri/Cargo.toml']).toMatch(/^name = "slide-studio"$/m);
  });
});
