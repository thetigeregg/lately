import { TestBed } from '@angular/core/testing';
import { AlertController } from '@ionic/angular';
import { vi } from 'vitest';
import { STORAGE_ENGINE } from '../core/data/storage-engine';
import { DEFAULT_SETTINGS, type UserSettings } from '../core/models/settings';
import { NotificationsService } from '../notifications/notifications.service';
import { SettingsPage } from './settings.page';
import { SettingsService } from './settings.service';

const storage = {
  getSettings: vi.fn<() => Promise<unknown>>(),
  putSettings: vi.fn<(settings: UserSettings) => Promise<void>>(),
};
const requestPermission = vi.fn<() => Promise<boolean>>();
const createAlert = vi.fn(() =>
  Promise.resolve({
    present: () => Promise.resolve(),
    onDidDismiss: () => Promise.resolve({ role: 'cancel' }),
  })
);

/** An Ionic change event from a control now showing `target`. */
function changed(target: { checked?: boolean; value?: unknown }): never {
  return { target } as never;
}

describe('SettingsPage', () => {
  let page: SettingsPage;
  let settings: SettingsService;

  beforeEach(async () => {
    vi.clearAllMocks();
    storage.getSettings.mockResolvedValue(undefined);
    storage.putSettings.mockResolvedValue();
    requestPermission.mockResolvedValue(true);
    TestBed.configureTestingModule({
      providers: [
        { provide: STORAGE_ENGINE, useValue: storage },
        { provide: AlertController, useValue: { create: createAlert } },
        {
          provide: NotificationsService,
          useValue: { problem: () => null, requestPermission },
        },
      ],
    });
    TestBed.overrideComponent(SettingsPage, { set: { template: '', imports: [] } });
    await TestBed.compileComponents();
    settings = TestBed.inject(SettingsService);
    page = TestBed.createComponent(SettingsPage).componentInstance;
  });

  it('fills in settings an earlier version did not save', async () => {
    storage.getSettings.mockResolvedValue({ nudges: { maxPeople: 4 } });
    await settings.load();
    expect(settings.settings()).toEqual({
      ...DEFAULT_SETTINGS,
      nudges: { ...DEFAULT_SETTINGS.nudges, maxPeople: 4 },
    });
  });

  it('asks for permission when reminders are turned on, not off', async () => {
    await page.toggle('nudges', changed({ checked: true }));
    expect(page.nudges().enabled).toBe(true);
    await page.toggle('nudges', changed({ checked: false }));
    expect(page.nudges().enabled).toBe(false);
    expect(requestPermission).toHaveBeenCalledTimes(1);
  });

  it('keeps both of two changes made at once', async () => {
    await Promise.all([
      page.toggle('nudges', changed({ checked: true })),
      page.toggle('birthdays', changed({ checked: true })),
    ]);
    expect(page.nudges().enabled).toBe(true);
    expect(page.birthdays().enabled).toBe(true);
  });

  it('stays off without permission, and says why', async () => {
    requestPermission.mockResolvedValue(false);
    const target = { checked: true };
    await page.toggle('birthdays', changed(target));
    expect(target.checked).toBe(false);
    expect(page.birthdays().enabled).toBe(false);
    expect(createAlert).toHaveBeenCalledTimes(1);
  });

  it('stays off, and says so, when asking for permission fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    requestPermission.mockRejectedValueOnce(new Error('no'));
    const target = { checked: true };
    await page.toggle('nudges', changed(target));
    expect(target.checked).toBe(false);
    expect(createAlert).toHaveBeenCalledTimes(1);
  });

  it('ends up as last switched, however quickly', async () => {
    const target = { checked: true };
    const on = page.toggle('nudges', changed(target));
    target.checked = false;
    await Promise.all([on, page.toggle('nudges', changed(target))]);
    expect([target.checked, page.nudges().enabled]).toEqual([false, false]);
    target.checked = true;
    await page.toggle('nudges', changed(target));
    expect(page.nudges().enabled).toBe(true);
  });

  it('keeps chosen days in order, and at least one', async () => {
    await page.setWeekdays(changed({ value: [6, 1] }));
    expect(page.nudges().weekdays).toEqual([1, 6]);
    expect(page.weekdaysText()).toBe('Mon, Sat');
    const target = { value: [] as number[] };
    await page.setWeekdays(changed(target));
    expect(target.value).toEqual([1, 6]);
    await page.setWeekdays(changed({ value: [0, 1, 2, 3, 4, 5, 6] }));
    expect(page.weekdaysText()).toBe('Every day');
  });

  it('ignores a cleared time', async () => {
    await page.setTime('nudges', changed({ value: '10:30' }));
    expect(page.nudges().time).toBe('10:30');
    const target = { value: '' };
    await page.setTime('nudges', changed(target));
    expect(target.value).toBe('10:30');
  });

  it('turns on promise reminders', async () => {
    await page.toggle('promises', changed({ checked: true }));
    await page.setTime('promises', changed({ value: '08:30' }));
    expect(page.promises()).toEqual({ enabled: true, time: '08:30' });
  });

  it('turns on news reminders, for the day or the day after', async () => {
    await page.toggle('news', changed({ checked: true }));
    await page.setNewsDay(changed({ value: 'dayAfter' }));
    await page.setTime('news', changed({ value: '10:00' }));
    expect(page.news()).toEqual({ enabled: true, time: '10:00', when: 'dayAfter' });
    expect(requestPermission).toHaveBeenCalledTimes(1);
  });

  it('goes back to the old value when saving fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    storage.putSettings.mockRejectedValue(new Error('disk full'));
    const target = { value: '10:30' };
    await page.setTime('birthdays', changed(target));
    expect(target.value).toBe('09:00');
    expect(page.birthdays().time).toBe('09:00');
    const select = { value: 5 };
    await page.setMaxPeople(changed(select));
    expect(select.value).toBe(DEFAULT_SETTINGS.nudges.maxPeople);
  });
});
