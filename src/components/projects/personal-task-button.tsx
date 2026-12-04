"use client";

import { useState } from "react";
import { CreateTaskDialog } from "@/components/projects/create-task-dialog";
import { Button } from "@/components/ui/button";

export function PersonalTaskButton() {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button onClick={() => setOpen(true)}>Nouvelle tâche perso</Button>
      <CreateTaskDialog open={open} onClose={() => setOpen(false)} />
    </>
  );
}
