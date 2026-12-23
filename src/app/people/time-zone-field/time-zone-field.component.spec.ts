import { TestBed } from '@angular/core/testing';
import { TimeZoneFieldComponent } from './time-zone-field.component';

describe('TimeZoneFieldComponent', () => {
  beforeEach(async () => {
    TestBed.overrideComponent(TimeZoneFieldComponent, { set: { template: '', imports: [] } });
    await TestBed.compileComponents();
  });

  function create(zone: string | null, place: string): TimeZoneFieldComponent {
    const fixture = TestBed.createComponent(TimeZoneFieldComponent);
    fixture.componentRef.setInput('zone', zone);
    fixture.componentRef.setInput('place', place);
    return fixture.componentInstance;
  }

  it('starts from where they live, if that is in the list', () => {
    const field = create(null, 'Alfama, Lisbon');
    expect(field.found()).toEqual([]);
    field.open();
    expect(field.found().map(({ id }) => id)).toEqual(['Europe/Lisbon']);
    field.choose('Europe/Lisbon');
    expect([field.zone(), field.choosing()]).toEqual(['Europe/Lisbon', false]);
    expect(field.chosen()).toContain('Lisbon');
    // Still there while the list slides away.
    expect(field.found()).toHaveLength(1);
    field.closed();
    expect(field.found()).toEqual([]);
  });

  it('is not misled by countries, states, or parts of city names', () => {
    for (const place of ['Boston, USA', 'York, England', 'Portland, OR', '']) {
      const field = create(null, place);
      field.open();
      expect(field.query()).toBe('');
    }
  });

  it('lists everything otherwise, and can be cleared', () => {
    const field = create('Asia/Tokyo', 'A small village');
    field.open();
    expect(field.query()).toBe('');
    expect(field.found().length).toBeGreaterThan(100);
    field.choose(null);
    expect(field.chosen()).toBe('Not set');
  });
});
