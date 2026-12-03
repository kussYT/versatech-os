import assert from "node:assert/strict";
import test from "node:test";
import {
  countTodayAppointments,
  nextProjectAction,
  pickUpcomingHomeAgenda,
} from "./project-focus";

const now = new Date("2026-07-14T10:00:00Z");
const base = { title: "Publication", priority: "NORMAL", status: "TODO" } as const;

test("retient une seule prochaine tâche ouverte, en retard selon le jour Paris", () => {
  const dueAt = new Date("2026-07-13T21:59:59.999Z");
  const task = { ...base, id: "task-a", dueAt };
  const action = nextProjectAction([
    { ...task, id: "done", status: "DONE", dueAt: new Date("2026-07-10T00:00:00Z") },
    { ...task, id: "cancelled", status: "CANCELED", dueAt: new Date("2026-07-11T00:00:00Z") },
    { ...task, id: "today", dueAt: new Date("2026-07-13T22:00:00Z") },
    task,
    task,
  ], now);
  assert.deepEqual(action, { id: "task-a", title: base.title, dueAt: dueAt.toISOString(), priority: "NORMAL", timing: "overdue" });
  assert.equal(nextProjectAction([{ ...task, status: "IN_PROGRESS", dueAt: new Date("2026-07-13T22:00:00Z") }], now)?.timing, "today");
  assert.equal(nextProjectAction([{ ...task, dueAt: new Date("2026-07-14T22:00:00Z") }], now)?.timing, "upcoming");
});

test("départage deux échéances identiques par priorité et conserve une tâche sans date", () => {
  const task = { ...base, id: "normal", dueAt: null };
  const urgent = { ...task, id: "urgent", priority: "URGENT" } as const;
  assert.equal(nextProjectAction([task, urgent], now)?.id, "urgent");
  assert.equal(nextProjectAction([urgent], now)?.timing, "unscheduled");
  assert.equal(nextProjectAction([], now), null);
});

test("compte les seuls rendez-vous du jour Paris, y compris au changement d'heure", () => {
  const day = new Date("2026-03-29T10:00:00Z");
  const rdv = { kind: "event", eventType: "MEETING", entityId: "rdv",
    startsAt: "2026-03-28T23:00:00Z", endsAt: "2026-03-28T23:30:00Z" } as const;
  assert.equal(countTodayAppointments([
    rdv, rdv,
    { ...rdv, entityId: "visit", kind: "terrain_visit", eventType: null },
    { ...rdv, entityId: "admin", eventType: "ADMINISTRATIVE" },
    { ...rdv, entityId: "yesterday", startsAt: "2026-03-28T22:00:00Z", endsAt: "2026-03-28T23:00:00Z" },
    { ...rdv, entityId: "tomorrow", startsAt: "2026-03-29T22:00:00Z", endsAt: "2026-03-29T22:30:00Z" },
  ], day), 1);
  assert.equal(countTodayAppointments([], day), 0);
});

test("la tâche déjà affichée côté projet ne prend pas de place dans le calendrier d'accueil", () => {
  const task = { kind: "task", eventType: null, entityId: "next",
    startsAt: "2026-07-14T12:00:00Z", endsAt: "2026-07-14T12:00:00Z" } as const;
  const other = { ...task, entityId: "other" };
  assert.deepEqual(pickUpcomingHomeAgenda([
    task, { ...task, kind: "terrain_visit", entityId: "visit" }, other,
  ], new Set(["next"]), now, 1), [other]);
  assert.deepEqual(pickUpcomingHomeAgenda([], new Set(), now, 1), []);
});
