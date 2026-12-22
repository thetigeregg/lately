import angular from '@analogjs/vite-plugin-angular';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    projects: [
      {
        extends: true,
        // Angular's compiler (AOT-style transforms) so specs can set signal
        // inputs, resolve signal queries, and load styleUrl/templateUrl.
        plugins: [angular({ tsconfig: 'tsconfig.spec.json' })],
        test: {
          name: 'app',
          environment: 'jsdom',
          setupFiles: ['src/vitest.setup.ts'],
          include: ['src/**/*.spec.ts'],
          server: {
            deps: {
              inline: ['@ionic/angular', '@ionic/core'],
            },
          },
        },
      },
    ],
    coverage: {
      provider: 'v8',
      reportsDirectory: './coverage/app',
      reporter: ['text', 'html', 'lcov'],
      include: ['src/**/*.ts'],
      exclude: [
        '**/*.spec.ts',
        '**/*.contract.ts',
        '**/*.node.ts',
        'src/main.ts',
        'src/polyfills.ts',
        'src/zone-flags.ts',
        'src/vitest.setup.ts',
      ],
    },
  },
});
