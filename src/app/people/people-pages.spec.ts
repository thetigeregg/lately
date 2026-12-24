import type { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  ActionSheetController,
  AlertController,
  NavController,
  type ToggleCustomEvent,
} from '@ionic/angular';
import { vi } from 'vitest';
import { newPersonDetails, type Person } from '../core/models/person';
import { ME_ID, relationFromWords } from '../core/models/relationship';
import { today } from '../core/utils/day.util';
import { GroupsService } from '../groups/groups.service';
import { JournalService } from '../journal/journal.service';
import { ConnectPage } from './connect/connect.page';
import { PeopleDialogsService } from './people-dialogs.service';
import { PeoplePage } from './people.page';
import { PeopleService } from './people.service';
import { PersonFormPage } from './person-form/person-form.page';
import { PersonPage } from './person/person.page';
import { STORAGE_ENGINE } from '../core/data/storage-engine';

const nav = { navigateBack: vi.fn(), navigateRoot: vi.fn() };
const storage = {
  listPeople: () => Promise.resolve([]),
  getMeta: () => Promise.resolve(undefined),
  putGroup: () => Promise.resolve(),
  deleteGroup: () => Promise.resolve(),
  listRelationships: () => Promise.resolve([]),
  putPerson: vi.fn(() => Promise.resolve()),
  putInteraction: () => Promise.resolve(),
  putThread: () => Promise.resolve(),
  putRelationship: vi.fn(() => Promise.resolve()),
  deletePerson: vi.fn(() => Promise.resolve()),
  deleteRelationship: vi.fn(() => Promise.resolve()),
  runInTransaction: (_scope: unknown, action: () => Promise<unknown>) => action(),
};
let alertRole = 'destructive';
const alerts = {
  create: vi.fn((_options: { header: string; message: string }) =>
    Promise.resolve({
      present: () => Promise.resolve(),
      onDidDismiss: () => Promise.resolve({ role: alertRole }),
    })
  ),
};

function open<T>(page: Type<T>, id?: string): T {
  const fixture = TestBed.createComponent(page);
  if (id) {
    fixture.componentRef.setInput('id', id);
  }
  fixture.detectChanges();
  return fixture.componentInstance;
}

describe('people pages', () => {
  let people: PeopleService;
  let sam: Person;

  beforeEach(async () => {
    vi.clearAllMocks();
    alertRole = 'destructive';
    TestBed.configureTestingModule({
      providers: [
        { provide: STORAGE_ENGINE, useValue: storage },
        { provide: NavController, useValue: nav },
        { provide: AlertController, useValue: alerts },
        { provide: ActionSheetController, useValue: {} },
      ],
    });
    // Without their templates, which need a real browser.
    for (const page of [PeoplePage, PersonPage, PersonFormPage, ConnectPage]) {
      TestBed.overrideComponent(page as Type<unknown>, { set: { template: '', imports: [] } });
    }
    await TestBed.compileComponents();
    people = TestBed.inject(PeopleService);
    sam = await people.add({
      ...newPersonDetails('Sam', 'keepInTouch'),
      birthday: '--03-03',
    });
  });

  it('list shows people to keep in touch with, then those who are context only', async () => {
    const dave = await people.add(newPersonDetails('Dave', 'context'));
    await people.connect({ ...relationFromWords('nephew', 'aunt'), fromId: dave.id, toId: sam.id });
    const page = open(PeoplePage);
    expect(page.shown().map((p) => p.name)).toEqual(['Sam']);
    expect(page.shownContext().map((p) => p.name)).toEqual(['Dave']);
    expect(page.summaryOf(dave)).toEqual({ who: "Sam's nephew", last: '', next: '' });
    page.query.set('dav');
    expect(page.shown()).toEqual([]);
    expect(page.shownContext()).toHaveLength(1);
    page.query.set('sam');
    expect(page.shownContext()).toEqual([]);
  });

  it('list shows the last catch-up and the next dated thing, not past ones', async () => {
    const journal = TestBed.inject(JournalService);
    const page = open(PeoplePage);
    expect(page.summaryOf(sam)).toMatchObject({ last: 'No catch-ups logged yet', next: '' });
    await journal.saveInteraction(
      { personIds: [sam.id], method: 'call', day: today(), catchUp: true, note: '' },
      [
        { personId: sam.id, kind: 'theirs', title: 'Past', day: '2020-01-01' },
        { personId: sam.id, kind: 'theirs', title: 'Surgery', day: today() },
      ]
    );
    expect(page.summaryOf(sam)).toMatchObject({
      last: 'Last caught up today',
      next: 'Surgery, today',
    });
  });

  it('person page shows only filled-in details', () => {
    const page = open(PersonPage, sam.id);
    expect(page.details()).toEqual([
      { label: 'Keep in touch', value: 'Monthly' },
      { label: 'Birthday', value: 'March 3' },
    ]);
  });

  it('person page removes a connection only when confirmed', async () => {
    await people.connect({
      fromId: ME_ID,
      toId: sam.id,
      type: 'friend',
      label: '',
      reverseLabel: '',
    });
    const page = open(PersonPage, sam.id);
    alertRole = 'cancel';
    await page.disconnect(page.connections()[0]);
    expect(page.connections()).toHaveLength(1);
    alertRole = 'destructive';
    await page.disconnect(page.connections()[0]);
    expect(page.connections()).toEqual([]);
  });

  it('form adds a person and opens their page', async () => {
    const page = open(PersonFormPage);
    expect(page.canSave()).toBe(false);
    page.name.set('Nina');
    page.keepInTouch.set(false);
    await page.save();
    const nina = people.search('Nina')[0];
    expect(nina).toMatchObject({ kind: 'context', birthday: null });
    expect(nav.navigateBack).toHaveBeenCalledWith(['/tabs/people', nina.id]);
  });

  it('form keeps an unknown birth year unknown through an edit', async () => {
    const page = open(PersonFormPage, sam.id);
    expect([page.birthday(), page.yearUnknown()]).toEqual(['2000-03-03', true]);
    page.location.set('Denver');
    await page.save();
    expect(people.find(sam.id)).toMatchObject({ birthday: '--03-03', location: 'Denver' });
  });

  it('form stays open and says so when saving fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    storage.putPerson.mockRejectedValueOnce(new Error('disk full'));
    const page = open(PersonFormPage, sam.id);
    await page.save();
    expect(alerts.create).toHaveBeenCalledWith(expect.objectContaining({ message: 'disk full' }));
    expect(nav.navigateBack).not.toHaveBeenCalled();
    expect(page.canSave()).toBe(true);
  });

  it('form saves a custom rhythm, and needs a whole number of days', async () => {
    const page = open(PersonFormPage, sam.id);
    page.rhythmDays.set(null);
    expect(page.canSave()).toBe(false);
    page.rhythmDays.set(45);
    page.paused.set(true);
    await page.save();
    expect(people.find(sam.id)).toMatchObject({ rhythmDays: 45, paused: true });
    expect(open(PersonFormPage, sam.id).rhythmDays()).toBe(45);
    expect(open(PersonPage, sam.id).details()[0].value).toBe('Every 45 days (reminders paused)');
  });

  it('form asks roughly when you last caught up, until one is logged', async () => {
    const page = open(PersonFormPage);
    page.name.set('Nina');
    const recent = page.estimates().find(({ label }) => label === 'In the last month');
    page.estimatedCatchUp.set(recent?.day ?? null);
    await page.save();
    const nina = people.search('Nina')[0];
    expect(open(PersonPage, nina.id).lastCaughtUp()).toBe('Last caught up about 2 weeks ago');
    expect(open(PersonPage, nina.id).history()).toEqual([]);

    await TestBed.inject(JournalService).saveInteraction(
      { personIds: [nina.id], method: 'text', day: today(), catchUp: true, note: '' },
      []
    );
    expect(open(PersonFormPage, nina.id).hasLogged()).toBe(true);
    expect(open(PersonPage, nina.id).lastCaughtUp()).toBe('Last caught up today (message)');
  });

  it('form never saves a birth year nobody entered', async () => {
    const page = open(PersonFormPage, sam.id);
    page.changeYearUnknown(false);
    expect(page.birthday()).toBe('');
    page.changeYearUnknown(true);
    expect(page.birthday()).toBe('2000-03-03');
    page.changeYearUnknown(false);
    await page.save();
    expect(people.find(sam.id)?.birthday).toBe('--03-03');
    const edited = open(PersonFormPage, sam.id);
    edited.changeYearUnknown(false);
    edited.changeBirthday('1988-03-03');
    await edited.save();
    expect(people.find(sam.id)?.birthday).toBe('1988-03-03');
  });

  it('form can save when a half-entered rhythm is hidden', () => {
    const page = open(PersonFormPage, sam.id);
    page.rhythmDays.set(null);
    expect(page.canSave()).toBe(false);
    page.keepInTouch.set(false);
    expect(page.canSave()).toBe(true);
  });

  it('form still asks when you last caught up while the rough answer is used', async () => {
    await TestBed.inject(JournalService).saveInteraction(
      { personIds: [sam.id], method: 'call', day: '2020-01-01', catchUp: true, note: '' },
      []
    );
    expect(open(PersonFormPage, sam.id).hasLogged()).toBe(true);
    await people.update(sam.id, { ...sam, estimatedCatchUp: '2021-01-01' });
    expect(open(PersonFormPage, sam.id).hasLogged()).toBe(false);
  });

  it('form keeps an earlier rough answer when edited later', async () => {
    await people.update(sam.id, { ...sam, estimatedCatchUp: '2020-01-01' });
    const page = open(PersonFormPage, sam.id);
    expect(page.estimates()[0].day).toBe('2020-01-01');
    await page.save();
    expect(people.find(sam.id)?.estimatedCatchUp).toBe('2020-01-01');
  });

  it('form and page explain what being in a group changes', async () => {
    const nina = await people.add(newPersonDetails('Nina', 'keepInTouch'));
    await TestBed.inject(GroupsService).add({
      name: 'Us',
      memberIds: [sam.id, nina.id],
      rhythmDays: 7,
      catchUpWith: 'anyone',
      paused: false,
    });
    expect(open(PersonPage, sam.id).details()[0].value).toBe('With Us');
    const form = open(PersonFormPage, sam.id);
    expect(form.usesOwnRhythm()).toBe(false);
    expect(form.note()).toContain("You'll see Us on Today");
    form.remindSeparately.set(true);
    expect(form.usesOwnRhythm()).toBe(true);
    await form.save();
    expect(open(PersonPage, sam.id).details()[0].value).toBe('With Us and Monthly');
    form.keepInTouch.set(false);
    expect(form.note()).toContain('takes them out of Us');
  });

  it('form deletes a person when confirmed', async () => {
    const page = open(PersonFormPage, sam.id);
    await page.remove();
    expect(people.people()).toEqual([]);
    expect(nav.navigateRoot).toHaveBeenCalled();
  });

  it('connecting someone new adds them as context, worded from both sides', async () => {
    const page = open(ConnectPage, sam.id);
    page.otherId.set(page.newPerson);
    page.newName.set('Dave');
    page.chooseType(page.custom);
    expect(page.canSave()).toBe(false);
    page.label.set('roommate');
    expect(page.roleLabel()).toBe("Dave is Sam's");
    expect(page.reverseRoleLabel()).toBe("Sam is Dave's");
    await page.save();
    expect(people.search('Dave')[0].kind).toBe('context');
    expect(people.connectionsOf(sam.id)).toMatchObject([{ name: 'Dave', role: 'roommate' }]);
  });

  it('connecting me reads naturally', async () => {
    const page = open(ConnectPage, sam.id);
    page.otherId.set(ME_ID);
    page.chooseType('sibling');
    expect(page.roleLabel()).toBe("I am Sam's");
    expect(page.reverseRoleLabel()).toBe('Sam is my');
    await page.save();
    expect(people.connectionsOf(sam.id)).toMatchObject([{ name: 'Me', role: 'sibling' }]);
  });

  it('connecting offers more specific words for both sides, neutral unless chosen', async () => {
    const dave = await people.add(newPersonDetails('Dave', 'context'));
    const page = open(ConnectPage, dave.id);
    page.otherId.set(sam.id);
    page.chooseType('aunt or uncle');
    expect(page.choice()?.words).toEqual(['aunt or uncle', 'aunt', 'uncle']);
    expect([page.word(), page.reverseWord()]).toEqual(['aunt or uncle', 'niece or nephew']);
    page.word.set('aunt');
    page.reverseWord.set('nephew');
    // Changing my mind about the first starts over.
    page.chooseType('sibling');
    expect([page.word(), page.reverseWord()]).toEqual(['sibling', 'sibling']);
    page.word.set('sister');
    await page.save();
    expect(people.connectionsOf(dave.id)).toMatchObject([{ name: 'Sam', role: 'sister' }]);
    expect(people.connectionsOf(sam.id)).toMatchObject([{ name: 'Dave', role: 'sibling' }]);
  });

  it('a more specific word updates a connection, and a neutral one leaves it', async () => {
    const dave = await people.add(newPersonDetails('Dave', 'context'));
    const roles = (): string[] =>
      [dave.id, sam.id].flatMap((id) => people.connectionsOf(id).map(({ role }) => role));
    const connect = (word: string, reverse: string, fromId = sam.id, toId = dave.id) =>
      people.connect({ ...relationFromWords(word, reverse), fromId, toId });
    await connect('sibling', 'sibling');
    await connect('sister', 'sibling');
    expect(roles()).toEqual(['sister', 'sibling']);
    // Entered from the other side, without saying what Sam is again.
    await connect('brother', 'sibling', dave.id, sam.id);
    expect(roles()).toEqual(['sister', 'brother']);
    await connect('sibling', 'sibling');
    expect(roles()).toEqual(['sister', 'brother']);
    await connect('friend', 'friend');
    expect(roles()).toHaveLength(4);
  });

  it('chooses who to ask about someone context only', async () => {
    const mom = await people.add(newPersonDetails('Mom', 'keepInTouch'));
    const dave = await people.add(newPersonDetails('Dave', 'context'));
    const page = open(PersonPage, dave.id);
    expect(page.askWith()).toBe('');

    const form = open(PersonFormPage, dave.id);
    form.ngOnInit();
    expect(form.askable().map(({ name }) => name)).toEqual(['Mom', 'Sam']);
    expect(form.note()).toContain('Choose who to ask');
    form.askWith.set([mom.id, sam.id]);
    form.remindBirthday.set(true);
    expect(form.birthdayRemindersOff()).toBe(true);
    expect(form.note()).toContain('ask the people you chose');
    await form.save();
    expect(page.askWith()).toBe('Mom or Sam');
    expect(page.person()?.remindBirthday).toBe(true);

    // Someone who's become context only isn't asked any more.
    await people.update(mom.id, { ...mom, kind: 'context' });
    expect(page.askWith()).toBe('Sam');
    const again = open(PersonFormPage, dave.id);
    again.ngOnInit();
    expect(again.askWith()).toEqual([sam.id]);
    // Until they're someone to keep in touch with again.
    await again.save();
    await people.update(mom.id, { ...mom, kind: 'keepInTouch' });
    expect(page.askWith()).toBe('Mom or Sam');
  });

  it('connecting can choose to ask about someone context only, off unless chosen', async () => {
    const page = open(ConnectPage, sam.id);
    page.chooseOther(ME_ID);
    expect(page.askPair()).toBeNull();
    page.chooseOther(page.newPerson);
    expect([page.askLabel(), page.ask()]).toEqual(['Ask Sam about them', false]);
    page.newName.set('Leo');
    expect(page.askLabel()).toBe('Ask Sam about Leo');
    page.chooseType('child');
    page.ask.set(true);
    await page.save();
    const [leo] = people.search('Leo');
    expect(leo.askWith).toEqual([sam.id]);
    expect(open(PersonPage, sam.id).askAbout()).toBe('Ask about Leo (child)');

    // From the other page it's the same choice, and starts as it is.
    const other = open(ConnectPage, leo.id);
    other.chooseOther(sam.id);
    expect([other.askLabel(), other.ask()]).toEqual(['Ask Sam about Leo', true]);
    other.chooseType('friend');
    other.ask.set(false);
    await other.save();
    expect(people.find(leo.id)?.askWith).toEqual([]);
  });

  it('person page switches asking on and off, and back if saving fails', async () => {
    const mom = await people.add(newPersonDetails('Mom', 'keepInTouch'));
    const leo = await people.add({ ...newPersonDetails('Leo', 'context'), askWith: [mom.id] });
    await people.connect({ ...relationFromWords('child', 'parent'), fromId: leo.id, toId: sam.id });
    const page = open(PersonPage, sam.id);
    expect(page.canAskAbout(page.connections()[0])).toBe(true);
    expect(
      open(PersonPage, leo.id)
        .connections()
        .map((c) => page.canAskAbout(c))
    ).toEqual([false]);
    const flip = async (checked: boolean): Promise<boolean> => {
      const target = { checked };
      const event = { detail: { checked }, target } as unknown as ToggleCustomEvent;
      await page.setAskAbout(leo, event);
      return target.checked;
    };
    expect(await flip(true)).toBe(true);
    expect(people.find(leo.id)?.askWith).toEqual([mom.id, sam.id]);
    expect(page.askAbout()).toBe('Ask about Leo (child)');
    // What's going on is listed instead.
    const thread = { personId: leo.id, kind: 'theirs', title: 'School', day: null } as const;
    await TestBed.inject(JournalService).addThread(thread);
    expect(page.askAbout()).toBe('');
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    storage.putPerson.mockRejectedValueOnce(new Error('Full'));
    expect(await flip(false)).toBe(true);
    expect(people.find(leo.id)?.askWith).toEqual([mom.id, sam.id]);
    await flip(false);
    expect(people.find(leo.id)?.askWith).toEqual([mom.id]);
  });

  it('takes turns with who to ask about after each day we catch up', async () => {
    const journal = TestBed.inject(JournalService);
    for (const name of ['Ana', 'Ben', 'Cleo']) {
      await people.add({ ...newPersonDetails(name, 'context'), askWith: [sam.id] });
    }
    const turns = (): string =>
      people
        .reminderContexts()[0]
        .askAbout.map(({ who }) => who)
        .join();
    const log = (day: string, catchUp = true) =>
      journal.saveInteraction({ personIds: [sam.id], method: 'text', day, catchUp, note: '' }, []);
    expect(turns()).toBe('Ana,Ben,Cleo');
    await log('2026-01-01');
    expect(turns()).toBe('Cleo,Ana,Ben');
    await log('2026-01-01');
    await log('2026-01-02', false);
    expect(turns()).toBe('Cleo,Ana,Ben');
    await log('2026-01-03');
    expect(turns()).toBe('Ben,Cleo,Ana');
  });

  it('connecting asks both ways, only for what other connections do not show', async () => {
    const mom = await people.add(newPersonDetails('Mom', 'keepInTouch'));
    const page = open(ConnectPage, mom.id);
    page.chooseOther(ME_ID);
    page.chooseType('child');
    expect([page.word(), page.reverseWord()]).toEqual(['child', 'parent']);
    page.word.set('son');
    page.reverseWord.set('mother');
    await page.save();

    const withSam = open(ConnectPage, sam.id);
    withSam.chooseType('sibling');
    withSam.reverseWord.set('brother');
    withSam.chooseOther(ME_ID);
    // Filled in for me, and what I'd already picked for Sam stays.
    expect([withSam.word(), withSam.reverseWord()]).toEqual(['brother', 'brother']);
    withSam.word.set('sibling');
    withSam.chooseOther(mom.id);
    expect(withSam.word()).toBe('sibling');
    withSam.chooseOther(ME_ID);
    withSam.word.set('brother');
    await withSam.save();

    // Sam is my brother, so my mom is suggested as his.
    const samsPage = open(PersonPage, sam.id);
    const [suggested] = samsPage.family();
    expect(samsPage.family()).toMatchObject([
      { otherId: mom.id, name: 'Mom', role: 'mother', reverseRole: 'son' },
    ]);
    expect(people.familyOf(mom.id)).toMatchObject([{ name: 'Sam', role: 'son' }]);
    await Promise.all([samsPage.connectFamily(suggested), samsPage.connectFamily(suggested)]);
    expect(samsPage.family()).toEqual([]);
    expect(people.connectionsOf(mom.id)).toMatchObject([
      { name: 'Me', role: 'son' },
      { name: 'Sam', role: 'son' },
    ]);
  });

  it('hidden family is not suggested on either page again', async () => {
    const [mom, dave] = [
      await people.add(newPersonDetails('Mom', 'keepInTouch')),
      await people.add(newPersonDetails('Dave', 'context')),
    ];
    for (const child of [sam, dave]) {
      await people.connect({
        ...relationFromWords('mother', 'child'),
        fromId: mom.id,
        toId: child.id,
      });
    }
    const page = open(PersonPage, dave.id);
    expect(page.family()).toMatchObject([{ name: 'Sam', role: 'sibling' }]);
    await page.hideFamily(page.family()[0]);
    expect([page.family(), people.familyOf(sam.id)]).toEqual([[], []]);
    // Only as siblings: they can still turn out to be something else.
    expect(people.find(dave.id)?.notConnectedTo).toEqual([{ id: sam.id, kin: 'sibling' }]);
    // Editing them keeps it that way.
    await people.update(dave.id, newPersonDetails('David', 'context'));
    expect(page.family()).toEqual([]);
  });

  it('dialogs report whether a change was saved', async () => {
    expect(await TestBed.inject(PeopleDialogsService).attempt(() => Promise.resolve())).toBe(true);
  });
});
