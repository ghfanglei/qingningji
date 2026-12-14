export type DelegatedHandler = (event: Event, target: HTMLElement) => void;

export type ChildNodeInput = HTMLElement | Text | string | null | undefined | false;

/**
 * 轻量原生 DOM 节点构造器：避免巨型 innerHTML 拼接与整页重绘。
 */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | boolean | undefined> = {},
  children: ChildNodeInput[] = []
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === false) continue;
    if (value === true) {
      node.setAttribute(key, '');
    } else if (key === 'className') {
      node.className = value;
    } else {
      node.setAttribute(key, value);
    }
  }
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
  }
  return node;
}

/**
 * 清空并替换容器的子节点（用于局部组件挂载）。
 */
export function mountChildren(container: HTMLElement, children: ChildNodeInput[]): void {
  const frag = document.createDocumentFragment();
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    frag.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
  }
  container.replaceChildren(frag);
}

/**
 * 局部节点更新：按选择器更新指定 DOM 节点的文本或 HTML。
 */
export function updateNode(
  root: ParentNode,
  selector: string,
  content: string,
  mode: 'text' | 'html' = 'text'
): void {
  const el = root.querySelector<HTMLElement>(selector);
  if (!el) return;
  if (mode === 'html') {
    el.innerHTML = content;
  } else {
    el.textContent = content;
  }
}

/**
 * 事件委托：在容器节点上统一监听指定事件并按 selector 分发。
 */
export function delegate(
  container: HTMLElement,
  eventType: keyof HTMLElementEventMap,
  selector: string,
  handler: DelegatedHandler
): () => void {
  const listener = (event: Event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const matched = target.closest<HTMLElement>(selector);
    if (matched && container.contains(matched)) {
      handler(event, matched);
    }
  };

  container.addEventListener(eventType, listener);
  return () => {
    container.removeEventListener(eventType, listener);
  };
}
