/**
 * Enveloppe JSON du contrat `/api/v1`.
 * Pas de Prisma, pas de session : le proxy peut réutiliser le refus anonyme.
 */
import type { ServiceFieldErrors, ServiceResult } from "@/lib/services/_shared/result";

export const VOS_ERROR_CODES = [
  "AUTH_REQUIRED",
  "FORBIDDEN",
  "VALIDATION",
  "NOT_FOUND",
  "CONFLICT",
  "DEPENDENCY",
] as const;

export type VosErrorCode = (typeof VOS_ERROR_CODES)[number];

export type VosFailure = {
  ok: false;
  code: VosErrorCode;
  message: string;
  fieldErrors?: ServiceFieldErrors;
};

export type VosSuccess<T> = {
  ok: true;
  data: T;
};

export type VosBody<T> = VosSuccess<T> | VosFailure;

export type VosResult<T> = {
  status: number;
  body: VosBody<T>;
};

export const VOS_AUTH_REQUIRED_BODY: VosFailure = {
  ok: false,
  code: "AUTH_REQUIRED",
  message: "Authentification requise.",
};

const HTTP_STATUS: Record<VosErrorCode, number> = {
  AUTH_REQUIRED: 401,
  FORBIDDEN: 403,
  VALIDATION: 400,
  NOT_FOUND: 404,
  CONFLICT: 409,
  DEPENDENCY: 500,
};

export function vosFailure(
  code: VosErrorCode,
  message: string,
  fieldErrors?: ServiceFieldErrors,
): VosResult<never> {
  return {
    status: HTTP_STATUS[code],
    body: fieldErrors ? { ok: false, code, message, fieldErrors } : { ok: false, code, message },
  };
}

export function vosSuccess<T>(data: T, status = 200): VosResult<T> {
  return { status, body: { ok: true, data } };
}

function asVosErrorCode(code: string): VosErrorCode {
  return (VOS_ERROR_CODES as readonly string[]).includes(code) ? (code as VosErrorCode) : "DEPENDENCY";
}

export function fromService<T>(result: ServiceResult<T>): VosResult<T> {
  if (result.ok) {
    return vosSuccess(result.data);
  }
  const code = result.code === "CONFIRMATION_REQUIRED" ? "FORBIDDEN" : asVosErrorCode(result.code);
  return vosFailure(code, result.message, result.fieldErrors);
}
