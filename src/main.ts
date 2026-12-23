import {
  DOCUMENT,
  Injector,
  inject,
  provideAppInitializer,
  provideZoneChangeDetection,
} from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import {
  PreloadAllModules,
  RouteReuseStrategy,
  provideRouter,
  withComponentInputBinding,
  withPreloading,
} from '@angular/router';
import { IonicRouteStrategy, provideIonicAngular } from '@ionic/angular';

import { AppComponent } from './app/app.component';
import { routes } from './app/app.routes';
import { BackupService } from './app/backup/backup.service';
import { GroupsService } from './app/groups/groups.service';
import { STORAGE_ENGINE } from './app/core/data/storage-engine';
import { StorageEngineFactory } from './app/core/data/storage-engine.factory';
import { JournalService } from './app/journal/journal.service';
import { NotificationsService } from './app/notifications/notifications.service';
import { PeopleService } from './app/people/people.service';
import { watchTheClock } from './app/core/utils/day.util';
import { SettingsService } from './app/settings/settings.service';
import { showStartupError } from './app/startup-error';
import { ClaudeKeyService } from './app/suggestions/claude-key.service';

bootstrapApplication(AppComponent, {
  providers: [
    provideZoneChangeDetection(),
    { provide: RouteReuseStrategy, useClass: IonicRouteStrategy },
    provideIonicAngular({ mode: 'ios' }),
    provideRouter(routes, withPreloading(PreloadAllModules), withComponentInputBinding()),
    // Everything that reads STORAGE_ENGINE waits for this.
    provideAppInitializer(async () => {
      const injector = inject(Injector);
      watchTheClock(inject(DOCUMENT));
      await inject(StorageEngineFactory).initialize();
      // Looked up only now, because they inject STORAGE_ENGINE.
      await Promise.all([
        injector.get(PeopleService).load(),
        injector.get(JournalService).load(),
        injector.get(SettingsService).load(),
        injector.get(GroupsService).load(),
        injector.get(BackupService).load(),
        injector.get(ClaudeKeyService).load(),
      ]);
      injector.get(NotificationsService).start();
    }),
    {
      provide: STORAGE_ENGINE,
      useFactory: (factory: StorageEngineFactory) => factory.getEngine(),
      deps: [StorageEngineFactory],
    },
  ],
}).catch((error: unknown) => {
  console.error(error);
  showStartupError(error);
});
