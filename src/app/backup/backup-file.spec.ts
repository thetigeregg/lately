import { vi } from 'vitest';
import { saveBackupFile } from './backup-file';

const plugins = vi.hoisted(() => ({ share: vi.fn(), writeFile: vi.fn(), rmdir: vi.fn() }));
vi.mock('../core/utils/native-platform.util', () => ({ isNativePlatform: () => true }));
vi.mock('@capacitor/share', () => ({ Share: { share: plugins.share } }));
vi.mock('@capacitor/filesystem', () => ({
  Directory: { Cache: 'CACHE' },
  Encoding: { UTF8: 'utf8' },
  Filesystem: { writeFile: plugins.writeFile, rmdir: plugins.rmdir },
}));

describe('saveBackupFile on iOS', () => {
  const { share } = plugins;

  beforeEach(() => {
    vi.clearAllMocks();
    plugins.writeFile.mockResolvedValue({ uri: 'file:///a' });
    plugins.rmdir.mockResolvedValue(undefined);
  });

  it('says whether the file was saved somewhere', async () => {
    share.mockResolvedValueOnce({ activityType: 'com.apple.DocumentManagerUICore.SaveToFiles' });
    expect(await saveBackupFile('a', 'text')).toBe(true);
    share.mockResolvedValueOnce({ activityType: 'com.apple.UIKit.activity.CopyToPasteboard' });
    expect(await saveBackupFile('a', 'text')).toBe(false);
    share.mockRejectedValueOnce(new Error('Share canceled'));
    expect(await saveBackupFile('a', 'text')).toBe(false);
  });

  it('passes on other problems', async () => {
    share.mockRejectedValueOnce(new Error('Error sharing item'));
    await expect(saveBackupFile('a', 'text')).rejects.toThrow('Error sharing item');
  });

  it('keeps the file while the sheet may still be open, until the next backup', async () => {
    const steps: string[] = [];
    // There's no folder yet the first time.
    plugins.rmdir.mockImplementationOnce(() => {
      steps.push('clear');
      return Promise.reject(new Error("Folder doesn't exist"));
    });
    plugins.writeFile.mockImplementationOnce(() => {
      steps.push('write');
      return Promise.resolve({ uri: 'file:///a' });
    });
    share.mockImplementationOnce(() => {
      steps.push('share');
      return Promise.reject(new Error('Share canceled'));
    });
    await saveBackupFile('a', 'text');
    expect(steps).toEqual(['clear', 'write', 'share']);
    expect(plugins.rmdir).toHaveBeenCalledTimes(1);
  });
});
