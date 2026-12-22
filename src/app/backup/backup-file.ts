import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { isNativePlatform } from '../core/utils/native-platform.util';

/** The share sheet's Copy, which stores nothing. */
const COPY = 'com.apple.UIKit.activity.CopyToPasteboard';
const FOLDER = { path: 'backups', directory: Directory.Cache };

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

  // Cleared before the next backup rather than after this one: the share sheet
  // can stay open after "Share canceled", with the file still to be saved.
  await Filesystem.rmdir({ ...FOLDER, recursive: true }).catch(() => undefined);
  const { uri } = await Filesystem.writeFile({
    ...FOLDER,
    path: `${FOLDER.path}/${name}`,
    data: text,
    encoding: Encoding.UTF8,
    recursive: true,
  });
  try {
    const { activityType } = await Share.share({ files: [uri] });
    return activityType !== COPY;
  } catch (error: unknown) {
    if (error instanceof Error && error.message === 'Share canceled') {
      return false;
    }
    throw error;
  }
}
