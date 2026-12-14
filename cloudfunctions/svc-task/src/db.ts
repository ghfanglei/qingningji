export interface TaskDocRef {
  get(): Promise<{ data?: unknown }>;
  set(options: { data: Record<string, unknown> }): Promise<unknown>;
  update(options: { data: Record<string, unknown> }): Promise<unknown>;
  remove?(): Promise<unknown>;
}

export interface TaskQueryRef {
  limit(n: number): TaskQueryRef;
  get(): Promise<{ data: unknown[] }>;
}

export interface TaskCollection {
  doc(id: string): TaskDocRef;
  add(options: { data: Record<string, unknown> }): Promise<{ id?: string; _id?: string }>;
  where(query: Record<string, unknown>): TaskQueryRef;
}

export interface TaskDatabase {
  collection(name: string): TaskCollection;
  runTransaction<T>(work: (tx: TaskDatabase) => Promise<T>): Promise<T>;
}
