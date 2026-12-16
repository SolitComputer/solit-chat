import type { Poll } from "@/lib/polls";

// Shape bubble yang diterima UI (DM & grup disamakan di client).
export type BubbleMsg = {
  id: string;
  sender_id: string;
  sender_name?: string;
  sender_role?: string;
  content: string;
  reply_to_id?: string | null;
  pinned_at?: string | null;
  is_deleted: boolean;
  edited_at: string | null;
  created_at: string;
  attachment_url: string | null;
  attachment_type: string | null;
  attachment_name: string | null;
  attachment_size: number | null;
  attachment_signed_url?: string | null;
  poll_id?: string | null;
  poll?: Poll | null;

  // DM
  is_read?: boolean;
  receiver_id?: string;

  // Group
  read_count?: number;
};

export type ConvKind = "dm" | "group";
