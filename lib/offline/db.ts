import Dexie, { type EntityTable } from "dexie";

export type MutationKind = "session.upsert" | "session.complete" | "session.skip" | "setlog.upsert";

export interface QueuedMutation {
  id: string; // own id (uuid), independent of the payload's entity id
  kind: MutationKind;
  payload: Record<string, unknown>;
  createdAt: number;
}

const db = new Dexie("minmax-offline") as Dexie & {
  mutations: EntityTable<QueuedMutation, "id">;
};

db.version(1).stores({
  mutations: "id, createdAt",
});

export { db };
