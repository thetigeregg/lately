import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonItem,
  IonLabel,
  IonList,
  IonListHeader,
  IonRouterLink,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import { CONTACT_METHOD_LABELS } from '../../core/models/person';
import type { Interaction } from '../../core/models/journal';
import { formatDay, relativeDay } from '../../core/utils/day.util';
import { JournalService } from '../../journal/journal.service';
import { PeopleDialogsService } from '../people-dialogs.service';
import { PeopleService, type PersonConnection } from '../people.service';

@Component({
  selector: 'app-person',
  templateUrl: 'person.page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    IonBackButton,
    IonButton,
    IonButtons,
    IonContent,
    IonHeader,
    IonItem,
    IonLabel,
    IonList,
    IonListHeader,
    IonRouterLink,
    IonTitle,
    IonToolbar,
    RouterLink,
  ],
})
export class PersonPage {
  private readonly people = inject(PeopleService);
  private readonly dialogs = inject(PeopleDialogsService);
  private readonly journal = inject(JournalService);

  readonly methodLabels = CONTACT_METHOD_LABELS;
  readonly formatDay = formatDay;
  readonly relativeDay = relativeDay;

  readonly id = input.required<string>();
  readonly person = computed(() => this.people.find(this.id()));
  readonly connections = computed(() => this.people.connectionsOf(this.id()));
  readonly openThreads = computed(() => this.journal.openThreads(this.id()));
  readonly resolvedThreads = computed(() => this.journal.resolvedThreads(this.id()));
  readonly history = computed(() => this.journal.history(this.id()));
  readonly lastCatchUp = computed(() => this.journal.lastCatchUp(this.id()));
  /** What's going on with the people connected to them, such as a new grandchild. */
  readonly connectedThreads = computed(() => {
    const shown = new Set<string>();
    return this.connections().flatMap(({ person, role }) => {
      if (!person || shown.has(person.id)) {
        return [];
      }
      shown.add(person.id);
      return this.journal
        .openThreads(person.id)
        .filter((thread) => thread.kind === 'theirs')
        .map((thread) => ({ thread, about: `${person.name} (${role})` }));
    });
  });

  readonly details = computed(() => {
    const person = this.person();
    if (!person) {
      return [];
    }
    return [
      { label: 'Good to know', value: person.facts },
      { label: 'Birthday', value: person.birthday ? formatDay(person.birthday) : '' },
      { label: 'Lives in', value: person.location },
      {
        label: 'Prefers',
        value: person.preferredContact ? CONTACT_METHOD_LABELS[person.preferredContact] : '',
      },
    ].filter((detail) => detail.value);
  });

  describe({ method, catchUp, personIds }: Interaction): string {
    const what = method === 'text' && !catchUp ? 'Quick message' : CONTACT_METHOD_LABELS[method];
    const others = personIds
      .filter((id) => id !== this.id())
      .flatMap((id) => this.people.find(id)?.name ?? []);
    return others.length > 0 ? `${what} with ${others.join(', ')} too` : what;
  }

  async disconnect(connection: PersonConnection): Promise<void> {
    const confirmed = await this.dialogs.confirm(
      'Remove connection?',
      `${this.person()?.name ?? ''} and ${connection.name} will no longer be connected. Neither is deleted.`,
      'Remove'
    );
    if (confirmed) {
      await this.dialogs.attempt(() => this.people.disconnect(connection.relationshipId));
    }
  }
}
