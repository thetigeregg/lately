import { ChangeDetectionStrategy, Component, model, signal, type OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { IonInput, IonItem, IonSelect, IonSelectOption } from '@ionic/angular';
import { RHYTHMS } from '../../core/models/person';

const CUSTOM = 0;
const CUSTOM_START = 14;

/** "How often", as list items: a few presets, or a custom number of days. */
@Component({
  selector: 'app-rhythm-field',
  templateUrl: 'rhythm-field.component.html',
  styles: ':host { display: contents; }',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, IonInput, IonItem, IonSelect, IonSelectOption],
})
export class RhythmFieldComponent implements OnInit {
  /** Days between catch-ups, or null while a custom number isn't a whole one. */
  readonly days = model.required<number | null>();

  readonly presets = RHYTHMS;
  readonly custom = CUSTOM;
  readonly choice = signal(CUSTOM);
  readonly customDays = signal<number | null>(CUSTOM_START);

  ngOnInit(): void {
    const days = this.days();
    if (RHYTHMS.some((preset) => preset.days === days)) {
      this.choice.set(days ?? CUSTOM);
    } else {
      this.customDays.set(days);
    }
  }

  choose(choice: number): void {
    this.choice.set(choice);
    this.report();
  }

  setCustomDays(days: number | null): void {
    this.customDays.set(days);
    this.report();
  }

  private report(): void {
    const days = this.choice() === CUSTOM ? Number(this.customDays()) : this.choice();
    this.days.set(Number.isInteger(days) && days >= 1 ? days : null);
  }
}
