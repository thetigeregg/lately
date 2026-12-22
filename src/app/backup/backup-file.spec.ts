import { vi } from 'vitest';
import { saveBackupFile } from './backup-file';

const plugins = vi.hoisted(() => ({ share: vi.fn(), writeFile: vi.fn(), deleteFile: vi.fn() }));
vi.mock('../core/utils/native-platform.util', () => ({ isNativePlatform: () => true }));
vi.mock('@capacitor/share', () => ({ Share: { share: plugins.share } }));
vi.mock('@capacitor/filesystem', () => ({
  Directory: { Cache: 'CACHE' },
  Encoding: { UTF8: 'utf8' },
  Filesystem: { writeFile: plugins.writeFile, deleteFile: plugins.deleteFile },
}));

describe('saveBackupFile on iOS', () => {
  const { share } = plugins;

  beforeEach(() => {
    vi.clearAllMocks();
    plugins.writeFile.mockResolvedValue({ uri: 'file:///a' });
  });

  afterEach(() => {
    // The app never keeps its own copy.
    expect(plugins.deleteFile).toHaveBeenCalledWith({ path: 'a', directory: 'CACHE' });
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
});
