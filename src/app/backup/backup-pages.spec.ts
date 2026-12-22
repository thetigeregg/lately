import type { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NavController } from '@ionic/angular';
import { vi } from 'vitest';
import { PeopleDialogsService } from '../people/people-dialogs.service';
import { BackupError } from './backup-crypto';
import { BackupService, type OpenedBackup } from './backup.service';
import { BackupPage } from './create/backup.page';
import { RestorePage } from './restore/restore.page';

const PASSWORD = 'correct horse battery';
const nav = { navigateBack: vi.fn(), navigateRoot: vi.fn() };
const backups = { create: vi.fn(), open: vi.fn(), restore: vi.fn() };
const failures: string[] = [];
const dialogs = {
  confirm: vi.fn(),
  attempt: async (action: () => Promise<unknown>) => {
    try {
      await action();
      return true;
    } catch (error: unknown) {
      failures.push((error as Error).message);
      return false;
    }
  },
};
const opened: OpenedBackup = {
  createdAt: '2026-12-22T10:00:00.000Z',
  snapshot: {
    settings: null,
    people: [],
    relationships: [],
    groups: [],
    threads: [],
    interactions: [],
  },
};

describe('backup pages', () => {
  beforeEach(async () => {
    vi.resetAllMocks();
    failures.length = 0;
    TestBed.configureTestingModule({
      providers: [
        { provide: BackupService, useValue: backups },
        { provide: PeopleDialogsService, useValue: dialogs },
        { provide: NavController, useValue: nav },
      ],
    });
    for (const page of [BackupPage, RestorePage]) {
      TestBed.overrideComponent(page as Type<unknown>, { set: { template: '', imports: [] } });
    }
    await TestBed.compileComponents();
  });

  it('back up needs a long password, typed the same twice', () => {
    const page = TestBed.createComponent(BackupPage).componentInstance;
    page.password.set('short');
    page.repeated.set('short');
    expect(page.canSave()).toBe(false);
    page.password.set(PASSWORD);
    page.repeated.set('correct');
    expect([page.canSave(), page.problem()]).toEqual([false, '']);
    page.repeated.set('corrext');
    expect(page.problem()).toContain("don't match");
    page.repeated.set(PASSWORD);
    expect(page.canSave()).toBe(true);
  });

  it('back up stays open when canceled, and leaves once saved', async () => {
    const page = TestBed.createComponent(BackupPage).componentInstance;
    page.password.set(PASSWORD);
    page.repeated.set(PASSWORD);
    backups.create.mockResolvedValueOnce(false);
    await page.save();
    expect(nav.navigateBack).not.toHaveBeenCalled();
    backups.create.mockResolvedValueOnce(true);
    await page.save();
    expect(nav.navigateBack).toHaveBeenCalledWith('/tabs/settings');
  });

  it('restore opens the file, then replaces everything only once confirmed', async () => {
    const page = TestBed.createComponent(RestorePage).componentInstance;
    const file = { name: 'a.lately-backup', text: () => Promise.resolve('content') } as File;
    page.choose({ files: { item: () => file } as unknown as FileList });
    expect(page.canOpen()).toBe(false);
    page.password.set(PASSWORD);

    backups.open.mockRejectedValueOnce(new BackupError('The password is wrong'));
    await page.open();
    expect(failures).toEqual(['The password is wrong']);
    expect(page.opened()).toBeNull();

    backups.open.mockResolvedValueOnce(opened);
    await page.open();
    expect(backups.open).toHaveBeenLastCalledWith('content', PASSWORD);
    expect(page.madeOn()).toBe('December 22, 2026');

    dialogs.confirm.mockResolvedValueOnce(false);
    await page.restore(opened);
    expect(backups.restore).not.toHaveBeenCalled();
    dialogs.confirm.mockResolvedValueOnce(true);
    backups.restore.mockImplementationOnce(() => {
      expect(document.body.hasAttribute('inert')).toBe(true);
      return Promise.reject(new Error('disk full'));
    });
    await page.restore(opened);
    expect(document.body.hasAttribute('inert')).toBe(false);
    expect(page.opened()).toBe(opened);
    dialogs.confirm.mockResolvedValueOnce(true);
    await page.restore(opened);
    expect(backups.restore).toHaveBeenCalledWith(opened);
    expect([page.opened(), page.password(), page.fileName()]).toEqual([null, '', '']);
    expect(nav.navigateRoot).toHaveBeenCalledWith('/tabs/people');
  });
});
