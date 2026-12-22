import { Routes } from '@angular/router';
import { TabsPage } from './tabs/tabs.page';

export const routes: Routes = [
  {
    path: 'tabs',
    component: TabsPage,
    children: [
      {
        path: 'today',
        loadComponent: () => import('./today/today.page').then((m) => m.TodayPage),
      },
      {
        path: 'people',
        loadComponent: () => import('./people/people.page').then((m) => m.PeoplePage),
      },
      {
        path: 'people/new',
        loadComponent: () =>
          import('./people/person-form/person-form.page').then((m) => m.PersonFormPage),
      },
      {
        path: 'people/:id',
        loadComponent: () => import('./people/person/person.page').then((m) => m.PersonPage),
      },
      {
        path: 'people/:id/edit',
        loadComponent: () =>
          import('./people/person-form/person-form.page').then((m) => m.PersonFormPage),
      },
      {
        path: 'people/:id/connect',
        loadComponent: () => import('./people/connect/connect.page').then((m) => m.ConnectPage),
      },
      {
        path: 'settings',
        loadComponent: () => import('./settings/settings.page').then((m) => m.SettingsPage),
      },
      {
        // Temporary (docs/ARCHITECTURE.md → Build order, step 2).
        path: 'settings/model-test',
        loadComponent: () => import('./model-test/model-test.page').then((m) => m.ModelTestPage),
      },
      { path: '', redirectTo: '/tabs/today', pathMatch: 'full' },
    ],
  },
  { path: '**', redirectTo: '/tabs/today' },
];
