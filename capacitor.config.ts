import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  // App PROD's bundle ID. App DEV (`.dev`) overrides it in the Xcode project.
  appId: 'io.github.thetigeregg.lately',
  appName: 'Lately',
  webDir: 'www',
  experimental: {
    ios: {
      spm: {
        // iOS 26 as a package platform needs tools 6.2; Capacitor defaults to 5.9.
        swiftToolsVersion: '6.2',
      },
    },
  },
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
