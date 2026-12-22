import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  ActionSheetController,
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
import type { Interaction } from '../../core/models/journal';
import { addIcons } from 'ionicons';
import { call, chatbubble } from 'ionicons/icons';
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

  readonly formatDay = formatDay;
  readonly relativeDay = relativeDay;

  private readonly actionSheets = inject(ActionSheetController);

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
  /** Only what a phone link accepts, so "(555) 010-0000" works. */
  readonly dialable = computed(() => (this.person()?.phone ?? '').replace(/[^\d+*#]/g, ''));

  readonly details = computed(() => {
    const person = this.person();
    if (!person) {
      return [];
    }
    return [
      { label: 'Good to know', value: person.facts },
      { label: 'Birthday', value: person.birthday ? formatDay(person.birthday) : '' },
      { label: 'Lives in', value: person.location },
      { label: 'Prefers', value: person.preferredContact ?? '' },
      { label: 'Phone', value: person.phone },
    ].filter((detail) => detail.value);
  });

  constructor() {
    addIcons({ call, chatbubble });
  }

  /** Asks whether to call or text, then opens that app. */
  async reachOut(): Promise<void> {
    const open = (scheme: string) => (): void => {
      window.location.href = `${scheme}:${this.dialable()}`;
    };
    const sheet = await this.actionSheets.create({
      header: this.person()?.name,
      buttons: [
        { text: 'Call', icon: 'call', handler: open('tel') },
        { text: 'Text', icon: 'chatbubble', handler: open('sms') },
        { text: 'Cancel', role: 'cancel' },
      ],
    });
    await sheet.present();
  }

  describe({ method, catchUp, personIds }: Interaction): string {
    const what = { call: 'Call', visit: 'Visit', text: catchUp ? 'Text' : 'Quick text' }[method];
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
