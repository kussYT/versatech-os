import { parisDateKey } from "@/lib/dates";

export const VOS_TODAY_TIMEZONE = "Europe/Paris" as const;

export type VosTodayProject = {
  id: string;
  name: string;
  status: string;
  company: { id: string; name: string };
  nextAction: {
    id: string;
    title: string;
    dueAt: string | null;
    priority: string;
    timing: string;
  } | null;
};

export type VosToday = {
  generatedAt: string;
  civilDate: string;
  timezone: typeof VOS_TODAY_TIMEZONE;
  /** Rendez-vous du jour civil (MEETING). Les visites terrain n'y entrent pas. */
  appointments: number;
  activeProjects: VosTodayProject[];
  /** Vrai seulement sans projet actif et sans rendez-vous. */
  empty: boolean;
};

export type VosTodaySource = {
  generatedAt: string;
  appointments: number;
  activeProjects: readonly VosTodayProject[];
};

export function toVosToday(source: VosTodaySource, now: Date): VosToday {
  const activeProjects = source.activeProjects.map((project) => ({
    id: project.id,
    name: project.name,
    status: project.status,
    company: { id: project.company.id, name: project.company.name },
    nextAction: project.nextAction
      ? {
          id: project.nextAction.id,
          title: project.nextAction.title,
          dueAt: project.nextAction.dueAt,
          priority: project.nextAction.priority,
          timing: project.nextAction.timing,
        }
      : null,
  }));

  return {
    generatedAt: source.generatedAt,
    civilDate: parisDateKey(now),
    timezone: VOS_TODAY_TIMEZONE,
    appointments: source.appointments,
    activeProjects,
    empty: source.appointments === 0 && activeProjects.length === 0,
  };
}
