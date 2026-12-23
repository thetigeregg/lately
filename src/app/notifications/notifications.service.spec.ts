import { TestBed } from '@angular/core/testing';
import { NavigationEnd, Router } from '@angular/router';
import { Subject } from 'rxjs';
import { vi } from 'vitest';
import { STORAGE_ENGINE } from '../core/data/storage-engine';
import { newPersonDetails } from '../core/models/person';
import { PeopleService } from '../people/people.service';
import { SettingsService } from '../settings/settings.service';
import { NotificationsService } from './notifications.service';

interface Scheduled {
  id: number;
  body: string;
  schedule: unknown;
}
type Tap = (event: { notification: { extra?: unknown } }) => void;

const plugin = vi.hoisted(() => ({
  native: true,
  display: 'granted',
  pending: [] as { id: number }[],
  request: vi.fn(),
  schedule: vi.fn(),
  cancel: vi.fn(),
  addListener: vi.fn(),
}));

vi.mock('../core/utils/native-platform.util', () => ({ isNativePlatform: () => plugin.native }));
vi.mock('@capacitor/local-notifications', () => ({
  LocalNotifications: {
    checkPermissions: () => Promise.resolve({ display: plugin.display }),
    requestPermissions: plugin.request,
    getPending: () => Promise.resolve({ notifications: plugin.pending }),
    schedule: plugin.schedule,
    cancel: plugin.cancel,
    addListener: plugin.addListener,
  },
}));

const saved = (): Promise<void> => Promise.resolve();

describe('NotificationsService', () => {
  const events = new Subject<unknown>();
  const navigateByUrl = vi.fn(() => Promise.resolve(true));
  let service: NotificationsService;
  let people: PeopleService;
  let settings: SettingsService;

  beforeEach(async () => {
    vi.resetAllMocks();
    Object.assign(plugin, { native: true, display: 'granted', pending: [] });
    plugin.request.mockImplementation(() => Promise.resolve({ display: plugin.display }));
    TestBed.configureTestingModule({
      providers: [
        { provide: STORAGE_ENGINE, useValue: { putPerson: saved, putSettings: saved } },
        { provide: Router, useValue: { events, navigateByUrl } },
      ],
    });
    service = TestBed.inject(NotificationsService);
    people = TestBed.inject(PeopleService);
    settings = TestBed.inject(SettingsService);
    await people.add(newPersonDetails('Nina', 'keepInTouch'));
    await settings.update({ nudges: { enabled: true } });
  });

  function lastScheduled(): Scheduled[] {
    const [{ notifications }] = plugin.schedule.mock.lastCall as [{ notifications: Scheduled[] }];
    return notifications;
  }

  it('replaces the old plan and cancels what is left of it', async () => {
    plugin.pending = [{ id: 1 }, { id: 40 }];
    await service.refresh();
    expect(lastScheduled()[0]).toMatchObject({ id: 1, body: 'Time to catch up with Nina' });
    expect(plugin.cancel).toHaveBeenCalledWith({ notifications: [{ id: 40 }] });
    expect(service.problem()).toBeNull();
  });

  it('schedules by local calendar, so a new time zone keeps the hour', async () => {
    vi.useFakeTimers({ now: new Date(2027, 2, 1, 12), toFake: ['Date'] });
    await service.refresh();
    vi.useRealTimers();
    expect(lastScheduled()[0].schedule).toEqual({
      on: { year: 2027, month: 3, day: 3, hour: 18, minute: 0 },
    });
  });

  it('cancels everything once reminders are off', async () => {
    plugin.pending = [{ id: 1 }];
    await settings.update({ nudges: { enabled: false } });
    await service.refresh();
    expect(plugin.schedule).not.toHaveBeenCalled();
    expect(plugin.cancel).toHaveBeenCalledWith({ notifications: [{ id: 1 }] });
  });

  it('reports blocked notifications without asking again', async () => {
    plugin.display = 'denied';
    await service.refresh();
    expect(plugin.schedule).not.toHaveBeenCalled();
    expect(service.problem()).toBe('blocked');
    expect(plugin.request).not.toHaveBeenCalled();
    expect(await service.requestPermission()).toBe(false);
  });

  it('asks when reminders are on but iOS never asked, as after a restore', async () => {
    plugin.display = 'prompt';
    plugin.request.mockResolvedValue({ display: 'granted' });
    await service.refresh();
    expect(plugin.schedule).toHaveBeenCalled();
    expect(service.problem()).toBeNull();

    plugin.request.mockClear();
    await settings.update({ nudges: { enabled: false } });
    await service.refresh();
    expect(plugin.request).not.toHaveBeenCalled();
  });

  it('sends a snooze I chose the time of with everything off in Settings', async () => {
    await settings.update({ nudges: { enabled: false } });
    const [nina] = people.people();
    await people.setReminder(nina.id, {
      snoozedUntil: '2999-01-01',
      snoozeReminder: { time: '15:00', setOn: '2998-12-31' },
    });
    plugin.display = 'prompt';
    plugin.request.mockResolvedValue({ display: 'granted' });
    await service.refresh();
    expect(lastScheduled()).toMatchObject([{ id: 1, body: 'Time to catch up with Nina' }]);

    plugin.display = 'denied';
    await service.refresh();
    expect(service.problem()).toBe('blocked');
  });

  it('reports a failure, and recovers on the next try', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    plugin.schedule.mockRejectedValueOnce(new Error('no'));
    await service.refresh();
    expect(service.problem()).toBe('failed');
    expect(log).toHaveBeenCalled();
    await service.refresh();
    expect(service.problem()).toBeNull();
  });

  it('plans once more when something changes meanwhile', async () => {
    const first = service.refresh();
    await people.add(newPersonDetails('Theo', 'keepInTouch'));
    void service.refresh();
    void service.refresh();
    await first;
    expect(plugin.schedule).toHaveBeenCalledTimes(2);
    expect(lastScheduled()[0].body).toBe('Time to catch up with Nina and Theo');
  });

  it('plans again when data changes or the app is shown', async () => {
    service.start();
    TestBed.tick();
    await vi.waitFor(() => {
      expect(plugin.schedule).toHaveBeenCalledTimes(1);
    });
    await people.add(newPersonDetails('Theo', 'keepInTouch'));
    TestBed.tick();
    await vi.waitFor(() => {
      expect(plugin.schedule).toHaveBeenCalledTimes(2);
    });
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.waitFor(() => {
      expect(plugin.schedule).toHaveBeenCalledTimes(3);
    });
  });

  it('opens the right page when tapped, after the first page has loaded', () => {
    service.start();
    expect(plugin.addListener).not.toHaveBeenCalled();
    events.next(new NavigationEnd(1, '/', '/tabs/today'));
    const tap = plugin.addListener.mock.calls[0][1] as Tap;
    tap({ notification: { extra: { url: '/tabs/people/nina' } } });
    tap({ notification: {} });
    expect(navigateByUrl).toHaveBeenCalledExactlyOnceWith('/tabs/people/nina');
  });

  it('does nothing in a browser', async () => {
    plugin.native = false;
    service.start();
    TestBed.tick();
    expect(await service.requestPermission()).toBe(true);
    expect(plugin.schedule).not.toHaveBeenCalled();
  });
});
