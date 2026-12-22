import './web-crypto.node';
import { decryptBackup, encryptBackup } from './backup-crypto';

const PASSWORD = 'correct horse battery';
const MADE_ON = '2026-12-22T10:00:00.000Z';

describe('backup files', () => {
  let file: string;

  beforeAll(async () => {
    file = await encryptBackup('Nina’s note 🎂', PASSWORD, MADE_ON);
  });

  function changed(change: Record<string, unknown>): string {
    return JSON.stringify({ ...(JSON.parse(file) as object), ...change });
  }

  it('open with the password and show nothing without it', async () => {
    expect(file).not.toContain('Nina');
    expect(await decryptBackup(file, PASSWORD)).toEqual({
      content: 'Nina’s note 🎂',
      createdAt: MADE_ON,
    });
    await expect(decryptBackup(file, 'wrong')).rejects.toThrow('password is wrong');
  });

  it('treat an accented password the same however it was typed', async () => {
    const accented = await encryptBackup('x', 'caf\u00e9 au lait', MADE_ON);
    expect((await decryptBackup(accented, 'cafe\u0301 au lait')).content).toBe('x');
  });

  it('are locked differently every time', async () => {
    expect(await encryptBackup('Nina’s note 🎂', PASSWORD, MADE_ON)).not.toBe(file);
  });

  it('are refused when changed, including the date', async () => {
    const { data } = JSON.parse(file) as { data: string };
    const flipped = (data.startsWith('A') ? 'B' : 'A') + data.slice(1);
    await expect(decryptBackup(changed({ data: flipped }), PASSWORD)).rejects.toThrow('damaged');
    await expect(
      decryptBackup(changed({ createdAt: '2027-01-01T00:00:00.000Z' }), PASSWORD)
    ).rejects.toThrow('damaged');
  });

  it.each([
    ['not json', "isn't a Lately backup"],
    ['null', "isn't a Lately backup"],
    ['{"format":"other"}', "isn't a Lately backup"],
  ])('refuse other files: %s', async (text, message) => {
    await expect(decryptBackup(text, PASSWORD)).rejects.toThrow(message);
  });

  it('refuse newer versions, missing parts, and absurd work', async () => {
    await expect(decryptBackup(changed({ version: 3 }), PASSWORD)).rejects.toThrow('newer version');
    await expect(decryptBackup(changed({ salt: undefined }), PASSWORD)).rejects.toThrow('damaged');
    await expect(decryptBackup(changed({ iv: '*' }), PASSWORD)).rejects.toThrow('damaged');
    await expect(decryptBackup(changed({ iterations: 1e12 }), PASSWORD)).rejects.toThrow('damaged');
  });
});
