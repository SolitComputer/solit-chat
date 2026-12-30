// Kesalahan pengambilan data. `message` AMAN ditampilkan ke user: jangan pernah
// diisi token, URL internal, atau pesan mentah dari database/POS.
export type AlyaErrorKind =
  | "forbidden"
  | "pos_config"
  | "pos_down"
  | "pos_rejected"
  | "pos_failed"
  | "laba_account_missing"
  | "mismatch"
  | "db";

export class AlyaDataError extends Error {
  readonly kind: AlyaErrorKind;
  constructor(kind: AlyaErrorKind, message: string) {
    super(message);
    this.name = "AlyaDataError";
    this.kind = kind;
  }
}

export function safeErrorMessage(err: unknown): string {
  return err instanceof AlyaDataError ? err.message : "Terjadi kendala sistem saat mengambil data.";
}
