export type DomainErrorCode =
  | "not_found" | "invalid_input" | "slot_unavailable" | "not_allowed" | "expired" | "conflict";

export class DomainError extends Error {
  constructor(public code: DomainErrorCode, message: string, public data: Record<string, unknown> = {}) {
    super(message);
    this.name = "DomainError";
  }
}
