import { Injectable, inject } from '@angular/core';
import { AlertController } from '@ionic/angular';
import { newPersonDetails, type PersonKind } from '../core/models/person';
import { RELATION_CHOICES, relationFromWord, relationFromWords } from '../core/models/relationship';
import { hasPassed, toDay, toTime } from '../core/utils/day.util';
import type { ReminderTime } from '../core/models/journal';
import { NotificationsService } from '../notifications/notifications.service';
import { PeopleService } from './people.service';

@Injectable({ providedIn: 'root' })
export class PeopleDialogsService {
  private readonly alerts = inject(AlertController);
  private readonly people = inject(PeopleService);
  private readonly notifications = inject(NotificationsService);

  confirm(header: string, message: string, action: string): Promise<boolean> {
    return this.present(header, message, [
      { text: 'Cancel', role: 'cancel' },
      { text: action, role: 'destructive' },
    ]);
  }

  async tell(header: string, message: string): Promise<void> {
    await this.present(header, message, [{ text: 'OK', role: 'cancel' }]);
  }

  /** Before saving a reminder at a chosen time: asks to send notifications, or says they're off. */
  async allowReminder(): Promise<void> {
    const allowed = await this.notifications.requestPermission().catch((error: unknown) => {
      console.error(error);
      return false;
    });
    if (!allowed) {
      await this.tell(
        'Notifications are off',
        "This will be saved, but you won't be reminded until you turn on notifications for Lately in the iPhone Settings app."
      );
    }
  }

  /** Asks for a day and time still to come, starting from `suggested`. Null if canceled. */
  async askWhen(header: string, suggested: ReminderTime): Promise<ReminderTime | null> {
    const now = new Date();
    const alert = await this.alerts.create({
      header,
      inputs: [
        {
          name: 'when',
          type: 'datetime-local',
          value: `${suggested.day}T${suggested.time}`,
          min: `${toDay(now)}T${toTime(now)}`,
          attributes: { 'aria-label': 'Day and time' },
        },
      ],
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        { text: 'Remind me', role: 'choose' },
      ],
    });
    await alert.present();
    const { role, data } = await alert.onDidDismiss<{ values: { when: string } }>();
    if (role !== 'choose') {
      return null;
    }
    const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/.exec(data?.values.when ?? '');
    const when = match && { day: match[1], time: match[2] };
    if (!when || hasPassed(when)) {
      await this.tell('No reminder set', "Choose a day and time that's still to come.");
      return null;
    }
    return when;
  }

  /** Runs something and says so, under `failure`, if it didn't work. Returns whether it did. */
  async attempt(change: () => Promise<unknown>, failure = "Couldn't save"): Promise<boolean> {
    try {
      await change();
      return true;
    } catch (error: unknown) {
      console.error(error);
      const message = error instanceof Error ? error.message : String(error);
      await this.present(failure, message, [{ text: 'OK', role: 'cancel' }]);
      return false;
    }
  }

  /**
   * Asks for a new person's name and, given `connectedTo`, how they're
   * connected, which can be `filledIn` to be checked. Returns their ID, or null if canceled or not saved.
   */
  async addSomeoneNew(
    connectedTo: string | null,
    kind: PersonKind,
    filledIn = { name: '', relation: '' }
  ): Promise<string | null> {
    const other = connectedTo ? this.people.find(connectedTo) : undefined;
    const alert = await this.alerts.create({
      header: 'Someone new',
      inputs: [
        {
          name: 'name',
          value: filledIn.name,
          placeholder: 'Name',
          attributes: { autocapitalize: 'words' },
        },
        ...(other
          ? [
              {
                name: 'relation',
                value: filledIn.relation,
                placeholder: `${other.name}'s friend, sister, boss…`,
                attributes: { autocapitalize: 'off' },
              },
            ]
          : []),
      ],
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        { text: 'Add', role: 'add' },
      ],
    });
    await alert.present();
    const { role, data } = await alert.onDidDismiss<{
      values: { name: string; relation?: string };
    }>();
    const name = data?.values.name.trim();
    if (role !== 'add' || !name) {
      return null;
    }

    const details = newPersonDetails(name, kind);
    const relation = data?.values.relation?.trim();
    let id: string | null = null;
    await this.attempt(async () => {
      const person =
        other && relation
          ? await this.people.addConnected(details, {
              ...this.relationTo(other.id, relation),
              toId: other.id,
            })
          : await this.people.add(details);
      id = person.id;
    });
    return id;
  }

  /** Typing "mother" makes the other one her son, if it's known he's a man. */
  private relationTo(otherId: string, typed: string): ReturnType<typeof relationFromWord> {
    const word = typed.toLowerCase();
    const choice = RELATION_CHOICES.find(({ words }) => words.includes(word));
    return choice
      ? relationFromWords(word, this.people.wordFor(otherId, choice.reverseWords))
      : relationFromWord(typed);
  }

  private async present(
    header: string,
    message: string,
    buttons: { text: string; role: string }[]
  ): Promise<boolean> {
    const alert = await this.alerts.create({
      header,
      message,
      buttons,
      cssClass: 'multiline-alert',
    });
    await alert.present();
    return (await alert.onDidDismiss()).role === 'destructive';
  }
}
