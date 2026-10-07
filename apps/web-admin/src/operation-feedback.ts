export function beginOperation(message: string, trigger?: HTMLElement): () => void {
  const status = document.createElement('div');
  status.className = 'operation-feedback';
  const card = document.createElement('div');
  card.className = 'operation-feedback__card';
  card.setAttribute('role', 'status');
  card.setAttribute('aria-live', 'polite');
  const spinner = document.createElement('span');
  spinner.className = 'operation-feedback__spinner';
  spinner.setAttribute('aria-hidden', 'true');
  const label = document.createElement('span');
  label.textContent = message;
  card.append(spinner, label);
  status.append(card);
  document.body.append(status);

  const container = trigger?.closest('[role="dialog"], .modal-card');
  const controls = container ? Array.from(container.querySelectorAll<HTMLButtonElement>('button')) : trigger instanceof HTMLButtonElement ? [trigger] : [];
  const previous = controls.map((button) => ({ button, disabled: button.disabled }));
  previous.forEach(({ button }) => { button.disabled = true; button.setAttribute('aria-busy', 'true'); });

  return () => {
    status.remove();
    previous.forEach(({ button, disabled }) => { button.disabled = disabled; button.removeAttribute('aria-busy'); });
  };
}
