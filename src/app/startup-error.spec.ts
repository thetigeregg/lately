import { showStartupError } from './startup-error';

describe('showStartupError', () => {
  it('replaces the page with the reason, as text', () => {
    const body = document.createElement('body');
    body.innerHTML = '<app-root></app-root>';

    showStartupError(new Error('<b>database locked</b>'), body);

    expect(body.querySelector('app-root')).toBeNull();
    expect(body.querySelector('b')).toBeNull();
    expect(body.textContent).toContain('<b>database locked</b>');
  });

  it('handles errors that are not Error objects', () => {
    const body = document.createElement('body');
    showStartupError('plain failure', body);
    expect(body.textContent).toContain('plain failure');
  });
});
