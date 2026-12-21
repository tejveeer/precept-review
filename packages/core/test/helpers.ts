import {
  addDays,
  type Assessment,
  type PreceptOperation,
  type PreceptVersion,
  type Status,
} from "../src";

export function version(id: string, over: Partial<PreceptVersion> = {}): PreceptVersion {
  return {
    id,
    preceptId: `p-${id}`,
    position: 1,
    title: `Title ${id}`,
    boundary: null,
    effectiveFrom: null,
    retiredOn: null,
    ...over,
  };
}

export const assessment = (
  versionId: string,
  date: string,
  status: Status = "stable",
  observation: string | null = null,
): Assessment => ({ versionId, date, status, observation });

export interface World {
  versions: PreceptVersion[];
  assessments: Assessment[];
}

let nextId = 0;

/** Applies a plan the way the database will, so tests can check the result. */
export function apply(world: World, operations: readonly PreceptOperation[]): World {
  let { versions, assessments } = world;
  const patch = (id: string, change: Partial<PreceptVersion>) => {
    versions = versions.map((v) => (v.id === id ? { ...v, ...change } : v));
  };
  for (const op of operations) {
    const id = `new-${String(++nextId)}`;
    if (op.type === "create")
      versions = [
        ...versions,
        version(id, {
          title: op.title,
          boundary: op.boundary,
          effectiveFrom: op.effectiveFrom,
          position: versions.length + 1,
        }),
      ];
    else if (op.type === "update") patch(op.versionId, { title: op.title, boundary: op.boundary });
    else if (op.type === "retire") patch(op.versionId, { retiredOn: op.retiredOn });
    else if (op.type === "cancel") {
      const start = versions.find((v) => v.id === op.versionId)?.effectiveFrom ?? null;
      patch(op.versionId, { retiredOn: start });
      if (op.reopenVersionId) patch(op.reopenVersionId, { retiredOn: null });
    } else {
      const old = versions.find((v) => v.id === op.versionId);
      if (!old) throw new Error("Unknown version");
      patch(old.id, { retiredOn: op.effectiveFrom });
      versions = [
        ...versions,
        { ...old, id, title: op.title, boundary: op.boundary, effectiveFrom: op.effectiveFrom },
      ];
      if (op.moveAssessments)
        assessments = assessments.map((a) =>
          a.versionId === old.id && a.date >= op.effectiveFrom ? { ...a, versionId: id } : a,
        );
    }
  }
  return { versions, assessments };
}

/** A small repeatable random number generator, so a failure can be replayed from its seed. */
export function random(seed: number) {
  let state = seed;
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (max: number) => Math.floor(next() * max);
  return {
    int,
    chance: (p: number) => next() < p,
    pick: <T>(list: readonly T[]): T => {
      const item = list[int(list.length)];
      if (item === undefined) throw new Error("Empty list");
      return item;
    },
    dayNear: (date: string, spread: number) => addDays(date, int(spread * 2 + 1) - spread),
  };
}
