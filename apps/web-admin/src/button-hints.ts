export function applyButtonHints(root: HTMLElement, hints: Record<string, string>) {
  root.querySelectorAll<HTMLButtonElement>('button').forEach((button) => {
    const hint = Object.entries(hints).find(([selector]) => button.matches(selector))?.[1];
    button.title = hint || button.title || button.getAttribute('aria-label') || button.textContent?.trim() || '执行此操作';
  });
}
