import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  input,
  signal,
  viewChild,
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
  IonTitle,
  IonToggle,
  IonToolbar,
  NavController,
} from '@ionic/angular';
import { newPersonDetails } from '../../core/models/person';
import { ME_ID, RELATION_CHOICES, relationFromWords } from '../../core/models/relationship';
import { PeopleDialogsService } from '../people-dialogs.service';
import { PeopleService } from '../people.service';

const NEW_PERSON = 'new';
const CUSTOM = 'custom';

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
    IonToggle,
    IonToolbar,
  ],
})
export class ConnectPage {
  private readonly people = inject(PeopleService);
  private readonly dialogs = inject(PeopleDialogsService);
  private readonly nav = inject(NavController);

  readonly newPerson = NEW_PERSON;
  readonly me = ME_ID;
  readonly custom = CUSTOM;
  readonly choices = RELATION_CHOICES;

  readonly id = input.required<string>();
  readonly otherId = signal<string | null>(null);
  readonly newName = signal('');
  /** The neutral word of a choice, or `custom`. */
  readonly type = signal<string | null>(null);
  readonly choice = computed(() => RELATION_CHOICES.find(({ name }) => name === this.type()));
  /** One of the choice's words for each side, such as "aunt" and "nephew". */
  readonly word = signal('');
  readonly reverseWord = signal('');
  private readonly wordSelect = viewChild<string, ElementRef<HTMLIonSelectElement>>('wordSelect', {
    read: ElementRef,
  });
  private readonly reverseWordSelect = viewChild<string, ElementRef<HTMLIonSelectElement>>(
    'reverseWordSelect',
    { read: ElementRef }
  );
  private filledInWord = '';
  /** Lists to open next, one after another. */
  private toAsk: (() => ElementRef<HTMLIonSelectElement> | undefined)[] = [];
  readonly label = signal('');
  readonly reverseLabel = signal('');
  readonly saving = signal(false);
  readonly ask = signal(false);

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

  /** Who I could ask about whom: one I keep in touch with, about one who's context only. */
  readonly askPair = computed(() => {
    const person = this.people.find(this.id());
    const otherId = this.otherId();
    if (!person || !otherId || otherId === ME_ID) {
      return null;
    }
    const other = this.people.find(otherId);
    const [me, them] = [
      { id: person.id, name: person.name, kind: person.kind },
      { id: otherId, name: this.otherName(), kind: other?.kind ?? 'context' },
    ];
    if (me.kind === them.kind) {
      return null;
    }
    return me.kind === 'context' ? { about: me, with: them } : { about: them, with: me };
  });
  readonly askLabel = computed(() => {
    const pair = this.askPair();
    const about = pair?.about.name === 'They' ? 'them' : pair?.about.name;
    return pair ? `Ask ${pair.with.name} about ${about ?? ''}` : '';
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
      (this.type() !== CUSTOM || this.label().trim().length > 0)
  );

  chooseType(type: string): void {
    this.type.set(type);
    this.fillInWord();
    this.reverseWord.set(this.people.wordFor(this.id(), this.choice()?.reverseWords ?? ['']));
    const unclear = (side: 'words' | 'reverseWords', word: string): boolean => {
      const words = this.choice()?.[side] ?? [];
      return words.length > 1 && word === words[0];
    };
    // Only asks what other connections don't show already.
    this.toAsk = [
      ...(unclear('words', this.word()) ? [this.wordSelect] : []),
      ...(unclear('reverseWords', this.reverseWord()) ? [this.reverseWordSelect] : []),
    ];
  }

  chooseOther(id: string): void {
    this.otherId.set(id);
    const pair = this.askPair();
    this.ask.set(
      (pair && this.people.find(pair.about.id)?.askWith.includes(pair.with.id)) ?? false
    );
    // A word I picked myself stays.
    if (this.word() === this.filledInWord) {
      this.fillInWord();
    }
  }

  /** "Mother" rather than "parent", for people it's known of. */
  private fillInWord(): void {
    this.filledInWord = this.people.wordFor(this.otherId() ?? '', this.choice()?.words ?? ['']);
    this.word.set(this.filledInWord);
  }

  /** Once a list has closed, so that two aren't open at the same time. */
  async askNext(): Promise<void> {
    await this.toAsk.shift()?.()?.nativeElement.open();
  }

  async save(): Promise<void> {
    const otherId = this.otherId();
    const type = this.type();
    if (!this.canSave() || !otherId || !type) {
      return;
    }
    this.saving.set(true);
    const relation =
      type === CUSTOM
        ? ({ type: CUSTOM, label: this.label(), reverseLabel: this.reverseLabel() } as const)
        : relationFromWords(this.word(), this.reverseWord());
    const relationship = { ...relation, toId: this.id() };
    const pair = this.askPair();
    const saved = await this.dialogs.attempt(async () => {
      if (otherId === NEW_PERSON) {
        const askWith = pair && this.ask() ? [pair.with.id] : [];
        const details = { ...newPersonDetails(this.newName(), 'context'), askWith };
        await this.people.addConnected(details, relationship);
        return;
      }
      await this.people.connect({ ...relationship, fromId: otherId });
      if (pair) {
        await this.people.setAskWith(pair.about.id, pair.with.id, this.ask());
      }
    });
    this.saving.set(false);
    if (saved) {
      await this.nav.navigateBack(['/tabs/people', this.id()]);
    }
  }
}

function phrase(name: string): string {
  return name === 'They' ? 'They are' : `${name} is`;
}
