import { inject, provideAppInitializer, provideZoneChangeDetection } from '@angular/core';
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
import { STORAGE_ENGINE } from './app/core/data/storage-engine';
import { StorageEngineFactory } from './app/core/data/storage-engine.factory';
import { showStartupError } from './app/startup-error';

bootstrapApplication(AppComponent, {
  providers: [
    provideZoneChangeDetection(),
    { provide: RouteReuseStrategy, useClass: IonicRouteStrategy },
    provideIonicAngular({ mode: 'ios' }),
    provideRouter(routes, withPreloading(PreloadAllModules), withComponentInputBinding()),
    // Everything that reads STORAGE_ENGINE waits for this.
    provideAppInitializer(() => inject(StorageEngineFactory).initialize()),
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
