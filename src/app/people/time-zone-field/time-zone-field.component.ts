import { ChangeDetectionStrategy, Component, computed, input, model, signal } from '@angular/core';
import {
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonItem,
  IonLabel,
  IonList,
  IonModal,
  IonNote,
  IonSearchbar,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import { cityOf, searchTimeZones, timeThere } from '../../core/utils/time-zone.util';

/** Picks a time zone from a searchable list, starting from where someone lives. */
@Component({
  selector: 'app-time-zone-field',
  templateUrl: 'time-zone-field.component.html',
  styles: ':host { display: contents; }',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    IonButton,
    IonButtons,
    IonContent,
    IonHeader,
    IonItem,
    IonLabel,
    IonList,
    IonModal,
    IonNote,
    IonSearchbar,
    IonTitle,
    IonToolbar,
  ],
})
export class TimeZoneFieldComponent {
  readonly zone = model.required<string | null>();
  /** Such as "Lisbon, Portugal". */
  readonly place = input('');

  readonly choosing = signal(false);
  readonly query = signal('');
  readonly found = computed(() => (this.choosing() ? searchTimeZones(this.query()) : []));
  readonly chosen = computed(() => {
    const zone = this.zone();
    const there = timeThere(zone);
    return zone ? [cityOf(zone), there?.time].filter(Boolean).join(', ') : 'Not set';
  });

  open(): void {
    // The first part that is a city in the list, if any.
    const known = this.place()
      .split(',')
      .map((part) => part.trim())
      .find((part) => part && searchTimeZones(part).length > 0);
    this.query.set(this.zone() ? '' : (known ?? ''));
    this.choosing.set(true);
  }

  choose(zone: string | null): void {
    this.zone.set(zone);
    this.choosing.set(false);
  }

  timeIn(zone: string): string {
    return timeThere(zone)?.time ?? 'Same as you';
  }
}
