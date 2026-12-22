import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonInput,
  IonItem,
  IonList,
  IonSelect,
  IonSelectOption,
  IonTitle,
  IonToolbar,
  NavController,
} from '@ionic/angular';
import { newPersonDetails } from '../../core/models/person';
import { ME_ID, RELATIONSHIP_TYPES, type RelationshipType } from '../../core/models/relationship';
import { PeopleDialogsService } from '../people-dialogs.service';
import { PeopleService } from '../people.service';

const NEW_PERSON = 'new';

/** Connects the route's person to me, someone else, or someone new. */
@Component({
  selector: 'app-connect',
  templateUrl: 'connect.page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    IonBackButton,
    IonButton,
    IonButtons,
    IonContent,
    IonHeader,
    IonInput,
    IonItem,
    IonList,
    IonSelect,
    IonSelectOption,
    IonTitle,
    IonToolbar,
  ],
})
export class ConnectPage {
  private readonly people = inject(PeopleService);
  private readonly dialogs = inject(PeopleDialogsService);
  private readonly nav = inject(NavController);

  readonly newPerson = NEW_PERSON;
  readonly me = ME_ID;
  readonly types = RELATIONSHIP_TYPES;

  readonly id = input.required<string>();
  readonly otherId = signal<string | null>(null);
  readonly newName = signal('');
  readonly type = signal<RelationshipType | null>(null);
  readonly label = signal('');
  readonly reverseLabel = signal('');
  readonly saving = signal(false);

  readonly others = computed(() =>
    this.people.people().filter((person) => person.id !== this.id())
  );
  private readonly name = computed(() => this.people.find(this.id())?.name ?? '');
  private readonly otherName = computed(() => {
    const otherId = this.otherId();
    if (otherId === NEW_PERSON) {
      return this.newName().trim() || 'They';
    }
    return (otherId && this.people.find(otherId)?.name) || 'They';
  });

  /** "Priya is Sam's", completed by the chosen role. */
  readonly roleLabel = computed(() =>
    this.otherId() === ME_ID
      ? `I am ${this.name()}'s`
      : `${phrase(this.otherName())} ${this.name()}'s`
  );
  readonly reverseRoleLabel = computed(() => {
    if (this.otherId() === ME_ID) {
      return `${this.name()} is my`;
    }
    const other = this.otherName();
    return `${this.name()} is ${other === 'They' ? 'their' : `${other}'s`}`;
  });

  readonly canSave = computed(
    () =>
      !this.saving() &&
      this.otherId() !== null &&
      (this.otherId() !== NEW_PERSON || this.newName().trim().length > 0) &&
      this.type() !== null &&
      (this.type() !== 'custom' || this.label().trim().length > 0)
  );

  async save(): Promise<void> {
    const otherId = this.otherId();
    const type = this.type();
    if (!this.canSave() || !otherId || !type) {
      return;
    }
    this.saving.set(true);
    const relationship = {
      toId: this.id(),
      type,
      label: this.label(),
      reverseLabel: this.reverseLabel(),
    };
    const saved = await this.dialogs.attempt(() =>
      otherId === NEW_PERSON
        ? this.people.addConnected(newPersonDetails(this.newName(), 'context'), relationship)
        : this.people.connect({ ...relationship, fromId: otherId })
    );
    this.saving.set(false);
    if (saved) {
      await this.nav.navigateBack(['/tabs/people', this.id()]);
    }
  }
}

function phrase(name: string): string {
  return name === 'They' ? 'They are' : `${name} is`;
}
