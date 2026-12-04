import { z } from "zod";
import { fieldErrorsFromZod } from "@/lib/validations/company";

export const linkPlaneProjectSchema = z.object({
  projectId: z.string().min(1, "Projet introuvable"),
  planeProjectId: z.string().trim().min(1, "Choisissez un projet Plane"),
});

export const unlinkPlaneProjectSchema = z.object({
  projectId: z.string().min(1, "Projet introuvable"),
});

export type LinkPlaneProjectInput = z.infer<typeof linkPlaneProjectSchema>;

export { fieldErrorsFromZod };
