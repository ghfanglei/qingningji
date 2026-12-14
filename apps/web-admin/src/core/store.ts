export type Listener<T> = (state: T) => void;

export interface Store<T extends Record<string, unknown>> {
  getState(): T;
  setState(partial: Partial<T> | ((prev: T) => Partial<T>)): void;
  subscribe(listener: Listener<T>): () => void;
}

export function createStore<T extends Record<string, unknown>>(initialState: T): Store<T> {
  let state: T = { ...initialState };
  const listeners = new Set<Listener<T>>();

  return {
    getState() {
      return state;
    },
    setState(partial) {
      const nextPartial = typeof partial === 'function' ? partial(state) : partial;
      state = { ...state, ...nextPartial };
      for (const listener of listeners) {
        listener(state);
      }
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
