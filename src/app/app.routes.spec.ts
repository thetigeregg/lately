import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, RouterOutlet, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { STORAGE_ENGINE } from './core/data/storage-engine';
import { routes } from './app.routes';
import { TabsPage } from './tabs/tabs.page';

@Component({ selector: 'app-test-shell', template: '<router-outlet />', imports: [RouterOutlet] })
class ShellComponent {}

describe('routes', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        { provide: STORAGE_ENGINE, useValue: {} },
        provideRouter(
          routes.map((route) =>
            route.component === TabsPage ? { ...route, component: ShellComponent } : route
          )
        ),
      ],
    });
  });

  it.each([
    ['/', '/tabs/today'],
    ['/tabs', '/tabs/today'],
    ['/unknown', '/tabs/today'],
    ['/tabs/people', '/tabs/people'],
    ['/tabs/settings', '/tabs/settings'],
  ])('%s opens %s', async (from, to) => {
    await RouterTestingHarness.create(from);
    expect(TestBed.inject(Router).url).toBe(to);
  });
});
