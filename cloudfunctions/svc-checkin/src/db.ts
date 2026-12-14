export interface CheckinDocRef {
  get(): Promise<{ data?: unknown }>;
  set(options: { data: Record<string, unknown> }): Promise<unknown>;
  update(options: { data: Record<string, unknown> }): Promise<unknown>;
  remove?(): Promise<unknown>;
}

export interface CheckinQueryRef {
  limit(n: number): CheckinQueryRef;
  get(): Promise<{ data: unknown[] }>;
}

export interface CheckinCollection {
  doc(id: string): CheckinDocRef;
  add(options: { data: Record<string, unknown> }): Promise<{ id?: string; _id?: string }>;
  where(query: Record<string, unknown>): CheckinQueryRef;
}

export interface CheckinDatabase {
  collection(name: string): CheckinCollection;
  runTransaction<T>(work: (tx: CheckinDatabase) => Promise<T>): Promise<T>;
}
