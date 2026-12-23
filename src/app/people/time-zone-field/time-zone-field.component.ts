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
import { cityIn, cityOf, searchTimeZones, timeThere } from '../../core/utils/time-zone.util';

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
  /** Kept until the list has slid away, so it doesn't look empty meanwhile. */
  readonly listed = signal(false);
  readonly found = computed(() =>
    this.listed()
      ? searchTimeZones(this.query()).map((zone) => ({
          ...zone,
          time: timeThere(zone.id)?.time ?? 'Same as you',
        }))
      : []
  );
  readonly chosen = computed(() => {
    const zone = this.zone();
    const there = timeThere(zone);
    return zone ? [cityOf(zone), there?.time].filter(Boolean).join(', ') : 'Not set';
  });

  open(): void {
    this.query.set(this.zone() ? '' : cityIn(this.place()));
    this.listed.set(true);
    this.choosing.set(true);
  }

  choose(zone: string | null): void {
    this.zone.set(zone);
    this.choosing.set(false);
  }

  closed(): void {
    this.choosing.set(false);
    this.listed.set(false);
  }
}
