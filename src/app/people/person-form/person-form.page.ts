import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
  type OnInit,
} from '@angular/core';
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
  IonTextarea,
  IonTitle,
  IonToggle,
  IonToolbar,
  NavController,
} from '@ionic/angular';
import type { ContactMethod, PersonDetails } from '../../core/models/person';
import { PeopleDialogsService } from '../people-dialogs.service';
import { PeopleService } from '../people.service';

/** A leap year, so February 29 can be entered without knowing the year. */
const PLACEHOLDER_YEAR = '2000';

/** Adds a person, or edits the one in the route's `id`. */
@Component({
  selector: 'app-person-form',
  templateUrl: 'person-form.page.html',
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
    IonTextarea,
    IonTitle,
    IonToggle,
    IonToolbar,
  ],
})
export class PersonFormPage implements OnInit {
  private readonly people = inject(PeopleService);
  private readonly dialogs = inject(PeopleDialogsService);
  private readonly nav = inject(NavController);

  readonly id = input<string>();
  readonly backHref = computed(() => {
    const id = this.id();
    return id ? `/tabs/people/${id}` : '/tabs/people';
  });

  readonly name = signal('');
  readonly keepInTouch = signal(true);
  readonly facts = signal('');
  readonly birthday = signal('');
  readonly yearUnknown = signal(false);
  readonly location = signal('');
  readonly preferredContact = signal<ContactMethod | null>(null);
  readonly phone = signal('');
  readonly email = signal('');
  readonly saving = signal(false);
  readonly canSave = computed(() => this.name().trim().length > 0 && !this.saving());

  ngOnInit(): void {
    const id = this.id();
    const person = id ? this.people.find(id) : undefined;
    if (!person) {
      return;
    }
    this.name.set(person.name);
    this.keepInTouch.set(person.kind === 'keepInTouch');
    this.facts.set(person.facts);
    this.yearUnknown.set(person.birthday?.startsWith('--') ?? false);
    this.birthday.set((person.birthday ?? '').replace(/^--/, `${PLACEHOLDER_YEAR}-`));
    this.location.set(person.location);
    this.preferredContact.set(person.preferredContact);
    this.phone.set(person.phone);
    this.email.set(person.email);
  }

  async save(): Promise<void> {
    if (!this.canSave()) {
      return;
    }
    this.saving.set(true);
    const id = this.id();
    let savedId = id;
    const saved = await this.dialogs.attempt(async () => {
      if (id) {
        await this.people.update(id, this.details());
      } else {
        savedId = (await this.people.add(this.details())).id;
      }
    });
    this.saving.set(false);
    if (saved && savedId) {
      await this.nav.navigateBack(['/tabs/people', savedId]);
    }
  }

  async remove(): Promise<void> {
    const id = this.id();
    if (!id) {
      return;
    }
    const confirmed = await this.dialogs.confirm(
      `Delete ${this.people.find(id)?.name ?? 'this person'}?`,
      "Their details, connections, threads, and history are deleted. Notes you logged with other people too are kept for them. This can't be undone.",
      'Delete'
    );
    if (confirmed && (await this.dialogs.attempt(() => this.people.remove(id)))) {
      await this.nav.navigateRoot('/tabs/people', { animationDirection: 'back' });
    }
  }

  private details(): PersonDetails {
    const birthday = this.birthday();
    return {
      name: this.name(),
      kind: this.keepInTouch() ? 'keepInTouch' : 'context',
      facts: this.facts().trim(),
      birthday: birthday ? (this.yearUnknown() ? `--${birthday.slice(5)}` : birthday) : null,
      location: this.location().trim(),
      preferredContact: this.preferredContact(),
      phone: this.phone().trim(),
      email: this.email().trim(),
    };
  }
}
