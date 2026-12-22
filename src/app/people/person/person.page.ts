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
import { formatBirthday } from '../../core/models/person';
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

  readonly id = input.required<string>();
  readonly person = computed(() => this.people.find(this.id()));
  readonly connections = computed(() => this.people.connectionsOf(this.id()));
  /** Only what a phone link accepts, so "(555) 010-0000" works. */
  readonly dialable = computed(() => (this.person()?.phone ?? '').replace(/[^\d+*#]/g, ''));

  readonly details = computed(() => {
    const person = this.person();
    if (!person) {
      return [];
    }
    return [
      { label: 'Good to know', value: person.facts },
      { label: 'Birthday', value: person.birthday ? formatBirthday(person.birthday) : '' },
      { label: 'Lives in', value: person.location },
      { label: 'Prefers', value: person.preferredContact ?? '' },
      { label: 'Phone', value: person.phone },
      { label: 'Email', value: person.email },
    ].filter((detail) => detail.value);
  });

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
