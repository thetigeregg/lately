import { TestBed } from '@angular/core/testing';
import { TimeZoneFieldComponent } from './time-zone-field.component';

describe('TimeZoneFieldComponent', () => {
  async function create(zone: string | null, place: string): Promise<TimeZoneFieldComponent> {
    TestBed.overrideComponent(TimeZoneFieldComponent, { set: { template: '', imports: [] } });
    await TestBed.compileComponents();
    const fixture = TestBed.createComponent(TimeZoneFieldComponent);
    fixture.componentRef.setInput('zone', zone);
    fixture.componentRef.setInput('place', place);
    return fixture.componentInstance;
  }

  it('starts from where they live, if that is in the list', async () => {
    const field = await create(null, 'Alfama, Lisbon');
    expect(field.found()).toEqual([]);
    field.open();
    expect(field.found().map(({ id }) => id)).toEqual(['Europe/Lisbon']);
    field.choose('Europe/Lisbon');
    expect([field.zone(), field.choosing()]).toEqual(['Europe/Lisbon', false]);
    expect(field.chosen()).toContain('Lisbon');
  });

  it('lists everything otherwise, and can be cleared', async () => {
    const field = await create('Asia/Tokyo', 'A small village');
    field.open();
    expect(field.query()).toBe('');
    expect(field.found().length).toBeGreaterThan(100);
    field.choose(null);
    expect(field.chosen()).toBe('Not set');
  });
});
