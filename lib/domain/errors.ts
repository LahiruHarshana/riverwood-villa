export type DomainErrorCode =
  | "VALIDATION_ERROR"
  | "NOT_FOUND"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "INVENTORY_CONFLICT"
  | "INVALID_TRANSITION"
  | "CONFIGURATION_CONFLICT"
  | "IDEMPOTENCY_CONFLICT"
  | "EXCHANGE_RATE_REQUIRED"
  | "PUBLISH_INCOMPLETE"
  | "FEATURE_DISABLED"
  | "INDEX_MISSING"
  | "TRANSACTION_UNAVAILABLE"
  | "STALE_VERSION"
  | "MAPPING_REQUIRED"
  | "DUPLICATE_CODE"
  | "CIRCULAR_DEPENDENCY"
  | "PARENT_ARCHIVED"
  | "INVALID_ADJUSTMENT"
  | "INCOMPLETE_VILLA_CONFIGURATION"
  | "MISSING_ROOM_TYPE"
  | "DEPENDENCY_CONFLICT"
  | "PRICE_CHANGED"
  | "QUOTE_EXPIRED";

export class DomainError extends Error {
  readonly code: DomainErrorCode;
  readonly details?: unknown;
  readonly httpStatus: number;

  constructor(code: DomainErrorCode, message: string, options?: { details?: unknown; httpStatus?: number }) {
    super(message);
    this.name = "DomainError";
    this.code = code;
    this.details = options?.details;
    this.httpStatus =
      options?.httpStatus ??
      ({
        VALIDATION_ERROR: 400,
        NOT_FOUND: 404,
        UNAUTHORIZED: 401,
        FORBIDDEN: 403,
        INVENTORY_CONFLICT: 409,
        INVALID_TRANSITION: 409,
        CONFIGURATION_CONFLICT: 409,
        IDEMPOTENCY_CONFLICT: 409,
        EXCHANGE_RATE_REQUIRED: 400,
        PUBLISH_INCOMPLETE: 422,
        FEATURE_DISABLED: 503,
        INDEX_MISSING: 503,
        TRANSACTION_UNAVAILABLE: 503,
        STALE_VERSION: 409,
        MAPPING_REQUIRED: 422,
        DUPLICATE_CODE: 409,
        CIRCULAR_DEPENDENCY: 409,
        PARENT_ARCHIVED: 409,
        INVALID_ADJUSTMENT: 400,
        INCOMPLETE_VILLA_CONFIGURATION: 422,
        MISSING_ROOM_TYPE: 400,
        DEPENDENCY_CONFLICT: 409,
        PRICE_CHANGED: 409,
        QUOTE_EXPIRED: 409,
      }[code] ?? 400);
  }
}

export function isDomainError(error: unknown): error is DomainError {
  return error instanceof DomainError;
}
