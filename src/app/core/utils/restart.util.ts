/** Starts the app again from storage, for when what's in memory can't be trusted. */
export function restartApp(): void {
  location.replace('/');
}
