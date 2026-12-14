export interface AgentDocRef {
  get(): Promise<{ data?: unknown }>;
  set(options: { data: Record<string, unknown> }): Promise<unknown>;
  update(options: { data: Record<string, unknown> }): Promise<unknown>;
  remove?(): Promise<unknown>;
}

export interface AgentQueryRef {
  limit(n: number): AgentQueryRef;
  get(): Promise<{ data: unknown[] }>;
}

export interface AgentCollection {
  doc(id: string): AgentDocRef;
  add(options: { data: Record<string, unknown> }): Promise<{ id?: string; _id?: string }>;
  where(query: Record<string, unknown>): AgentQueryRef;
}

export interface AgentDatabase {
  collection(name: string): AgentCollection;
  runTransaction<T>(work: (tx: AgentDatabase) => Promise<T>): Promise<T>;
}
