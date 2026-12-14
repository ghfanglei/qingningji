export interface CoreDocRef {
  get(): Promise<{ data?: unknown }>;
  set(options: { data: Record<string, unknown> }): Promise<unknown>;
  update(options: { data: Record<string, unknown> }): Promise<unknown>;
  remove?(): Promise<unknown>;
}

export interface CoreQueryRef {
  limit(n: number): CoreQueryRef;
  get(): Promise<{ data: unknown[] }>;
}

export interface CoreCollection {
  doc(id: string): CoreDocRef;
  add(options: { data: Record<string, unknown> }): Promise<{ id?: string; _id?: string }>;
  where(query: Record<string, unknown>): CoreQueryRef;
}

export interface CoreDatabase {
  collection(name: string): CoreCollection;
  runTransaction<T>(work: (tx: CoreDatabase) => Promise<T>): Promise<T>;
}
