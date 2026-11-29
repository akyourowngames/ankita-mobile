import { Platform } from 'react-native';
import type { LibraryItem } from './types.ts';

const EXTENSION: Record<string, string> = { 'application/pdf': 'pdf', 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' };

export function libraryFileName(item: LibraryItem): string {
  const base = item.title.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'document';
  return `${base}.${EXTENSION[item.asset?.mimeType || ''] || 'bin'}`;
}

/** Writes the stored bytes to the cache and opens the phone's document viewer. */
export async function shareLibraryAsset(item: LibraryItem): Promise<string> {
  if (!item.asset) throw new Error('This item has no file to open.');
  if (Platform.OS === 'web') throw new Error('Open this document in the phone app.');
  const [fs, sharing] = await Promise.all([import('expo-file-system/legacy'), import('expo-sharing')]);
  if (!fs.cacheDirectory) throw new Error('This phone has no cache folder for documents.');
  if (!(await sharing.isAvailableAsync())) throw new Error('Opening documents is unavailable on this phone. Delete the item to remove it.');
  const directory = `${fs.cacheDirectory}ankita-library/`;
  await fs.makeDirectoryAsync(directory, { intermediates: true }).catch(() => {});
  const uri = `${directory}${libraryFileName(item)}`;
  await fs.writeAsStringAsync(uri, item.asset.data, { encoding: fs.EncodingType.Base64 });
  await sharing.shareAsync(uri, { mimeType: item.asset.mimeType, dialogTitle: `Open ${item.title}` });
  return 'Choose an app to open this document.';
}
