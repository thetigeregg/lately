import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  IonButton,
  IonButtons,
  IonContent,
  IonFab,
  IonFabButton,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonRouterLink,
  IonSearchbar,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { add, create } from 'ionicons/icons';
import type { Person } from '../core/models/person';
import { relativeDay, today } from '../core/utils/day.util';
import { describeLastCaughtUp, lastCaughtUp } from '../journal/last-caught-up';
import { JournalService } from '../journal/journal.service';
import { PeopleService } from './people.service';

/** People to keep in touch with; searching covers everyone. */
@Component({
  selector: 'app-people',
  templateUrl: 'people.page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    IonButton,
    IonButtons,
    IonContent,
    IonFab,
    IonFabButton,
    IonHeader,
    IonIcon,
    IonItem,
    IonLabel,
    IonList,
    IonRouterLink,
    IonSearchbar,
    IonTitle,
    IonToolbar,
    RouterLink,
  ],
})
export class PeoplePage {
  private readonly people = inject(PeopleService);
  private readonly journal = inject(JournalService);

  readonly query = signal('');
  readonly searching = computed(() => this.query().trim().length > 0);
  readonly shown = computed(() =>
    this.searching() ? this.people.search(this.query()) : this.people.keepInTouch()
  );
  readonly contextCount = computed(
    () => this.people.people().length - this.people.keepInTouch().length
  );

  /** When you last caught up, and the next dated thing in their life. */
  summaryOf(person: Person): { last: string; next: string } {
    const last = lastCaughtUp(person, this.journal.lastCatchUp(person.id));
    const next = this.journal
      .openThreads(person.id)
      .find((thread) => thread.day && thread.day >= today());
    return {
      last: last || person.kind === 'keepInTouch' ? describeLastCaughtUp(last) : '',
      next: next?.day ? `${next.title}, ${relativeDay(next.day)}` : '',
    };
  }

  constructor() {
    addIcons({ add, create });
  }
}
