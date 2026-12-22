/** Replaces the blank page left by a failed bootstrap with a readable message. */
export function showStartupError(error: unknown, body: HTMLElement = document.body): void {
  const main = document.createElement('main');
  main.setAttribute('role', 'alert');
  main.className = 'startup-error';

  const title = document.createElement('h1');
  title.textContent = "Lately couldn't start";
  const advice = document.createElement('p');
  advice.textContent =
    "Nothing has been deleted. Close the app and open it again. Don't delete the app: that would erase its data.";
  const detail = document.createElement('p');
  detail.textContent = error instanceof Error ? error.message : String(error);

  main.append(title, advice, detail);
  body.replaceChildren(main);
}
