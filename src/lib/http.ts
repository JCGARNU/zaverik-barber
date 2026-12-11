import { NextResponse } from "next/server";
import { DomainError } from "@/core/errors";

const STATUS: Record<string, number> = {
  not_found: 404, invalid_input: 400, slot_unavailable: 409, expired: 410, conflict: 409,
  not_allowed: 403,
};

export function errorResponse(err: unknown) {
  if (err instanceof DomainError) {
    return NextResponse.json({ error: { code: err.code, message: err.message, ...err.data } }, { status: STATUS[err.code] ?? 400 });
  }
  console.error(err);
  return NextResponse.json({ error: { code: "server", message: "Algo falló. Intenta de nuevo." } }, { status: 500 });
}

export const COOKIE_OPTS = { httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 365 };
