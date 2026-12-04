export const PLANE_STATUSES = [
  "Intake",
  "Ready for Agent",
  "In Progress",
  "In Review",
  "Done",
  "Cancelled",
] as const;

export type PlaneStatus = (typeof PLANE_STATUSES)[number];

export const PLANE_ACTIVE_STATUSES: readonly PlaneStatus[] = [
  "Intake",
  "Ready for Agent",
  "In Progress",
  "In Review",
];

export type PlaneStateGroup =
  | "backlog"
  | "unstarted"
  | "started"
  | "completed"
  | "cancelled"
  | "triage";

export const PLANE_PRIORITIES = [
  "urgent",
  "high",
  "medium",
  "low",
  "none",
] as const;

export type PlanePriority = (typeof PLANE_PRIORITIES)[number];

export type PlaneProject = {
  id: string;
  name: string;
  identifier: string;
  url: string;
};

export type PlaneState = {
  id: string;
  name: string;
  group: PlaneStateGroup | null;
  status: PlaneStatus | null;
};

export type PlaneWorkItem = {
  id: string;
  projectId: string;
  /** Clé lisible, ex. `VTOS-7`. */
  key: string;
  sequenceId: number;
  title: string;
  priority: PlanePriority;
  stateId: string | null;
  stateName: string | null;
  stateGroup: PlaneStateGroup | null;
  /** Statut Versatech normalisé, `null` si l'état Plane est inconnu. */
  status: PlaneStatus | null;
  url: string;
  createdAt: string | null;
  updatedAt: string | null;
};

export type PlaneRawProject = {
  id?: unknown;
  name?: unknown;
  identifier?: unknown;
};

export type PlaneRawState = {
  id?: unknown;
  name?: unknown;
  group?: unknown;
};

export type PlaneRawWorkItem = {
  id?: unknown;
  project?: unknown;
  sequence_id?: unknown;
  name?: unknown;
  priority?: unknown;
  state?: unknown;
  created_at?: unknown;
  updated_at?: unknown;
};

const STATUS_BY_NORMALIZED_NAME = new Map<string, PlaneStatus>(
  PLANE_STATUSES.map((status) => [normalizeName(status), status]),
);

STATUS_BY_NORMALIZED_NAME.set("canceled", "Cancelled");

const STATE_GROUPS: readonly PlaneStateGroup[] = [
  "backlog",
  "unstarted",
  "started",
  "completed",
  "cancelled",
  "triage",
];

function normalizeName(value: string) {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null;
}

export function mapPlaneStatus(
  stateName: string | null | undefined,
  group?: PlaneStateGroup | null,
): PlaneStatus | null {
  if (stateName) {
    const byName = STATUS_BY_NORMALIZED_NAME.get(normalizeName(stateName));
    if (byName) {
      return byName;
    }
  }

  if (group === "completed") {
    return "Done";
  }
  if (group === "cancelled") {
    return "Cancelled";
  }

  return null;
}

export function mapPlanePriority(value: unknown): PlanePriority {
  return typeof value === "string" &&
    (PLANE_PRIORITIES as readonly string[]).includes(value)
    ? (value as PlanePriority)
    : "none";
}

export function mapPlaneStateGroup(value: unknown): PlaneStateGroup | null {
  return typeof value === "string" &&
    (STATE_GROUPS as readonly string[]).includes(value)
    ? (value as PlaneStateGroup)
    : null;
}

export function isPlaneStatusActive(status: PlaneStatus | null) {
  return status !== null && PLANE_ACTIVE_STATUSES.includes(status);
}

export function isPlaneWorkItemActive(
  item: Pick<PlaneWorkItem, "status" | "stateGroup">,
) {
  if (item.status) {
    return isPlaneStatusActive(item.status);
  }

  return item.stateGroup !== "completed" && item.stateGroup !== "cancelled";
}

export function buildPlaneWorkItemKey(identifier: string, sequenceId: number) {
  return `${identifier}-${sequenceId}`;
}

export function buildPlaneProjectUrl(
  appBaseUrl: string,
  workspaceSlug: string,
  projectId: string,
) {
  return `${trimTrailingSlash(appBaseUrl)}/${encodeURIComponent(workspaceSlug)}/projects/${encodeURIComponent(projectId)}/`;
}

export function buildPlaneWorkItemUrl(
  appBaseUrl: string,
  workspaceSlug: string,
  key: string,
) {
  return `${trimTrailingSlash(appBaseUrl)}/${encodeURIComponent(workspaceSlug)}/browse/${encodeURIComponent(key)}/`;
}

function trimTrailingSlash(value: string) {
  return value.replace(/\/+$/, "");
}

export function mapPlaneProject(
  raw: PlaneRawProject,
  options: { appBaseUrl: string; workspaceSlug: string },
): PlaneProject | null {
  const id = asString(raw.id);
  const name = asString(raw.name);
  const identifier = asString(raw.identifier);
  if (!id || !name || !identifier) {
    return null;
  }

  return {
    id,
    name,
    identifier,
    url: buildPlaneProjectUrl(options.appBaseUrl, options.workspaceSlug, id),
  };
}

export function mapPlaneState(raw: PlaneRawState): PlaneState | null {
  const id = asString(raw.id);
  const name = asString(raw.name);
  if (!id || !name) {
    return null;
  }

  const group = mapPlaneStateGroup(raw.group);

  return { id, name, group, status: mapPlaneStatus(name, group) };
}

/**
 * Un work item Plane référence son état par id (réponse par défaut) ou par
 * objet (`expand=state`). Les deux formes sont acceptées.
 */
export function mapPlaneWorkItem(
  raw: PlaneRawWorkItem,
  options: {
    project: Pick<PlaneProject, "id" | "identifier">;
    states: ReadonlyMap<string, PlaneState>;
    appBaseUrl: string;
    workspaceSlug: string;
  },
): PlaneWorkItem | null {
  const id = asString(raw.id);
  const title = asString(raw.name);
  const sequenceId =
    typeof raw.sequence_id === "number" && Number.isInteger(raw.sequence_id)
      ? raw.sequence_id
      : null;
  if (!id || !title || sequenceId === null) {
    return null;
  }

  let stateId: string | null = null;
  let stateName: string | null = null;
  let stateGroup: PlaneStateGroup | null = null;

  if (typeof raw.state === "string") {
    stateId = asString(raw.state);
  } else if (raw.state && typeof raw.state === "object") {
    const embedded = raw.state as PlaneRawState;
    stateId = asString(embedded.id);
    stateName = asString(embedded.name);
    stateGroup = mapPlaneStateGroup(embedded.group);
  }

  const known = stateId ? options.states.get(stateId) : undefined;
  if (known) {
    stateName = known.name;
    stateGroup = known.group;
  }

  const key = buildPlaneWorkItemKey(options.project.identifier, sequenceId);

  return {
    id,
    projectId: options.project.id,
    key,
    sequenceId,
    title,
    priority: mapPlanePriority(raw.priority),
    stateId,
    stateName,
    stateGroup,
    status: mapPlaneStatus(stateName, stateGroup),
    url: buildPlaneWorkItemUrl(options.appBaseUrl, options.workspaceSlug, key),
    createdAt: asString(raw.created_at),
    updatedAt: asString(raw.updated_at),
  };
}
