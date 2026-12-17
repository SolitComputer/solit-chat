// Batas waktu edit pesan: 2 jam sejak dikirim.
export const EDIT_WINDOW_MS = 2 * 60 * 60 * 1000;

// Dipakai client untuk menyembunyikan tombol "Edit" kalau sudah lewat 2 jam.
export function canStillEdit(createdAt: string): boolean {
  return Date.now() - new Date(createdAt).getTime() < EDIT_WINDOW_MS;
}