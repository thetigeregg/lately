import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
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
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import { PeopleDialogsService } from '../../people/people-dialogs.service';
import { ClaudeKeyService } from '../claude-key.service';
import { ClaudeService } from '../claude.service';

/** Turns suggestions on with my Claude API key, or off by removing it. */
@Component({
  selector: 'app-claude-key',
  templateUrl: 'key.page.html',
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
    IonTitle,
    IonToolbar,
  ],
})
export class ClaudeKeyPage {
  private readonly keys = inject(ClaudeKeyService);
  private readonly claude = inject(ClaudeService);
  private readonly dialogs = inject(PeopleDialogsService);

  readonly hasKey = this.keys.hasKey;
  readonly entered = signal('');
  readonly busy = signal(false);
  readonly canSave = computed(() => !this.busy() && this.entered().trim() !== '');

  /** The key is only kept if Claude accepts it. */
  async save(): Promise<void> {
    if (!this.canSave()) {
      return;
    }
    this.busy.set(true);
    const key = this.entered().trim();
    const saved = await this.dialogs.attempt(async () => {
      await this.claude.check(key);
      await this.keys.save(key);
    }, "Suggestions aren't on");
    this.busy.set(false);
    if (saved) {
      this.entered.set('');
    }
  }

  async remove(): Promise<void> {
    const confirmed = await this.dialogs.confirm(
      'Turn off suggestions?',
      'Your key is removed from this phone. To turn them on again, you need to enter it again.',
      'Turn off'
    );
    if (confirmed) {
      await this.dialogs.attempt(() => this.keys.remove());
    }
  }
}
