import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  // App PROD's bundle ID. App DEV (`.dev`) overrides it in the Xcode project.
  appId: 'io.github.thetigeregg.lately',
  appName: 'Lately',
  webDir: 'www',
  plugins: {
    // User data is kept out of iCloud device backups on purpose (SPEC.md →
    // Data and security). Backups go to the owner's server only.
    CapacitorSQLite: {
      iosDatabaseLocation: 'Library/CapacitorDatabase',
      iosExcludeFromBackup: true,
      iosIsEncryption: false,
    },
  },
};

export default config;
