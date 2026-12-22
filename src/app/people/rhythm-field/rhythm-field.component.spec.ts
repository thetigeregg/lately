import { TestBed } from '@angular/core/testing';
import { RhythmFieldComponent } from './rhythm-field.component';

describe('RhythmFieldComponent', () => {
  beforeEach(() => {
    TestBed.overrideComponent(RhythmFieldComponent, { set: { template: '', imports: [] } });
  });

  function open(days: number): RhythmFieldComponent {
    const fixture = TestBed.createComponent(RhythmFieldComponent);
    fixture.componentRef.setInput('days', days);
    fixture.detectChanges();
    return fixture.componentInstance;
  }

  it('shows a preset, or a custom number of days', () => {
    expect(open(7).choice()).toBe(7);
    const custom = open(45);
    expect([custom.choice(), custom.customDays()]).toEqual([custom.custom, 45]);
  });

  it('reports only whole numbers of days', () => {
    const field = open(30);
    field.choose(field.custom);
    expect(field.days()).toBe(14);
    field.setCustomDays(null);
    expect(field.days()).toBeNull();
    field.setCustomDays(2.5);
    expect(field.days()).toBeNull();
    field.setCustomDays(10);
    expect(field.days()).toBe(10);
    field.choose(7);
    expect(field.days()).toBe(7);
  });
});
