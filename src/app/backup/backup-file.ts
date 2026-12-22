import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { isNativePlatform } from '../core/utils/native-platform.util';

/** The share sheet's Copy, which stores nothing. */
const COPY = 'com.apple.UIKit.activity.CopyToPasteboard';

/**
 * Offers the file to save or send: the share sheet on iOS, a download in the
 * browser. Returns whether it was; a browser doesn't say, so it's assumed.
 */
export async function saveBackupFile(name: string, text: string): Promise<boolean> {
  if (!isNativePlatform()) {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/octet-stream' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
    URL.revokeObjectURL(url);
    return true;
  }

  const file = { path: name, directory: Directory.Cache };
  const { uri } = await Filesystem.writeFile({ ...file, data: text, encoding: Encoding.UTF8 });
  try {
    const { activityType } = await Share.share({ files: [uri] });
    return activityType !== COPY;
  } catch (error: unknown) {
    if (error instanceof Error && error.message === 'Share canceled') {
      return false;
    }
    throw error;
  } finally {
    await Filesystem.deleteFile(file);
  }
}
