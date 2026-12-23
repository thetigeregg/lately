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
        path: 'people/log',
        loadComponent: () => import('./journal/log/log.page').then((m) => m.LogPage),
      },
      {
        path: 'people/log/:interactionId',
        loadComponent: () => import('./journal/log/log.page').then((m) => m.LogPage),
      },
      {
        path: 'people/visit',
        loadComponent: () => import('./journal/visit/visit.page').then((m) => m.VisitPage),
      },
      {
        path: 'people/group/new',
        loadComponent: () =>
          import('./groups/group-form/group-form.page').then((m) => m.GroupFormPage),
      },
      {
        path: 'people/group/:groupId',
        loadComponent: () => import('./groups/group/group.page').then((m) => m.GroupPage),
      },
      {
        path: 'people/group/:groupId/edit',
        loadComponent: () =>
          import('./groups/group-form/group-form.page').then((m) => m.GroupFormPage),
      },
      {
        path: 'people/group/:groupId/new-thread',
        loadComponent: () => import('./journal/thread/thread.page').then((m) => m.ThreadPage),
      },
      {
        path: 'people/thread/:threadId',
        loadComponent: () => import('./journal/thread/thread.page').then((m) => m.ThreadPage),
      },
      {
        path: 'people/:id/new-thread',
        loadComponent: () => import('./journal/thread/thread.page').then((m) => m.ThreadPage),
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
        path: 'settings/backup',
        loadComponent: () => import('./backup/create/backup.page').then((m) => m.BackupPage),
      },
      {
        path: 'settings/restore',
        loadComponent: () => import('./backup/restore/restore.page').then((m) => m.RestorePage),
      },
      {
        path: 'settings/suggestions',
        loadComponent: () => import('./suggestions/key/key.page').then((m) => m.ClaudeKeyPage),
      },
      { path: '', redirectTo: '/tabs/today', pathMatch: 'full' },
    ],
  },
  { path: '**', redirectTo: '/tabs/today' },
];
