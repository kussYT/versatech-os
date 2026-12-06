"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { CalendarDayPanel } from "@/components/calendar/calendar-day-panel";
import { CalendarEventDialog } from "@/components/calendar/calendar-event-dialog";
import { CalendarMonthGrid } from "@/components/calendar/calendar-month-grid";
import { PageHeader } from "@/components/layout/page-header";
import { MotionGroup } from "@/components/motion/animate-in";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  addMonths,
  defaultSelectedDay,
  eachDateKey,
  formatDayTitle,
  formatMonthTitle,
  toYearMonthKey,
} from "@/lib/calendar/dates";
import type {
  CalendarCompanyOption,
  CalendarItem,
  CalendarProjectOption,
} from "@/lib/calendar/types";

type CalendarViewProps = {
  year: number;
  month: number;
  today: string;
  items: CalendarItem[];
  companies: CalendarCompanyOption[];
  projects: CalendarProjectOption[];
};

function itemsOnDay(items: CalendarItem[], dateKey: string) {
  return items.filter((entry) => eachDateKey(entry.startsAt, entry.endsAt).includes(dateKey));
}

export function CalendarView({ year, month, today, items, companies, projects }: CalendarViewProps) {
  const [selectedDay, setSelectedDay] = useState(() => defaultSelectedDay(year, month, today));
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<CalendarItem | null>(null);

  const agendaItems = useMemo(
    () => items.filter((entry) => entry.kind !== "task"),
    [items],
  );

  const selectedItems = useMemo(
    () => itemsOnDay(agendaItems, selectedDay),
    [agendaItems, selectedDay],
  );
  const selectedTasks = useMemo(
    () => itemsOnDay(items, selectedDay).filter((entry) => entry.kind === "task"),
    [items, selectedDay],
  );

  const previous = addMonths(year, month, -1);
  const next = addMonths(year, month, 1);
  const [todayYear, todayMonth] = today.split("-").map(Number);
  const currentMonthKey = toYearMonthKey(todayYear ?? year, (todayMonth ?? month + 1) - 1);
  const viewingCurrentMonth = toYearMonthKey(year, month) === currentMonthKey;

  function openCreate() {
    setEditingItem(null);
    setDialogOpen(true);
  }

  function openEdit(item: CalendarItem) {
    setEditingItem(item);
    setDialogOpen(true);
  }

  return (
    <div className="space-y-6">
      <MotionGroup index={0} as="header">
        <PageHeader
          meta="Agenda"
          title="Calendrier"
          description="Les rendez-vous, sans mélanger tâches et événements."
          actions={
            <Button onClick={openCreate}>
              <Plus className="size-4" aria-hidden="true" />
              Nouvel événement
            </Button>
          }
        />
      </MotionGroup>

      <MotionGroup index={1}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-h2 capitalize text-foreground">{formatMonthTitle(year, month)}</h2>
          <div className="flex items-center gap-2">
            <Link
              href={`/calendrier?month=${toYearMonthKey(previous.year, previous.month)}`}
              className={buttonVariants({ variant: "secondary", size: "icon" })}
              aria-label="Mois précédent"
            >
              <ChevronLeft className="size-4" aria-hidden="true" />
            </Link>
            {viewingCurrentMonth ? (
              <Button variant="secondary" size="sm" onClick={() => setSelectedDay(today)}>
                Aujourd&apos;hui
              </Button>
            ) : (
              <Link
                href="/calendrier"
                className={buttonVariants({ variant: "secondary", size: "sm" })}
              >
                Aujourd&apos;hui
              </Link>
            )}
            <Link
              href={`/calendrier?month=${toYearMonthKey(next.year, next.month)}`}
              className={buttonVariants({ variant: "secondary", size: "icon" })}
              aria-label="Mois suivant"
            >
              <ChevronRight className="size-4" aria-hidden="true" />
            </Link>
          </div>
        </div>

        <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1.7fr)_minmax(19rem,1fr)]">
          <Card className="p-3 sm:p-4">
            <CalendarMonthGrid
              year={year}
              month={month}
              items={agendaItems}
              selectedDay={selectedDay}
              today={today}
              onSelectDay={(dateKey) => {
                setSelectedDay(dateKey);
                setSelectedId(null);
              }}
            />
          </Card>

          <Card className="p-4 sm:p-5">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h3 className="text-section capitalize text-foreground">
                  {formatDayTitle(selectedDay)}
                </h3>
                <p className="mt-1 text-meta text-muted">
                  {selectedItems.length === 0
                    ? "Aucun rendez-vous"
                    : `${selectedItems.length} rendez-vous`}
                </p>
              </div>
              <Button variant="secondary" size="sm" onClick={openCreate}>
                Ajouter
              </Button>
            </div>
            <CalendarDayPanel
              dateKey={selectedDay}
              items={selectedItems}
              selectedId={selectedId}
              onSelect={(entry) => setSelectedId(entry.id)}
              onEdit={openEdit}
              emptyTitle="Rien de prévu"
              emptyDescription="Créez un rendez-vous pour ce jour."
            />
            {selectedTasks.length > 0 ? (
              <p className="mt-4 border-t border-border/50 pt-3 text-meta text-muted">
                {selectedTasks.length} tâche
                {selectedTasks.length > 1 ? "s" : ""} ce jour —{" "}
                <Link href="/taches" className="font-medium text-primary hover:text-primary-hover">
                  ouvrir Tâches
                </Link>
              </p>
            ) : null}
          </Card>
        </div>
      </MotionGroup>

      <CalendarEventDialog
        open={dialogOpen}
        onClose={() => {
          setDialogOpen(false);
          setEditingItem(null);
        }}
        selectedDay={selectedDay}
        item={editingItem}
        companies={companies}
        projects={projects}
      />
    </div>
  );
}
