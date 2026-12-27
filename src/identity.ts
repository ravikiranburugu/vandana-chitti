export type Access = {
  role: "admin" | "staff" | "member";
  member_id: string | null;
};
export type Account = {
  user_id: string;
  role: "staff" | "member";
  member_id: string | null;
  name: string;
  identifier: string;
  active: boolean;
  created_at: string;
};
export {
  normalizePhone,
  checkPassword,
} from "../supabase/functions/_shared/identity.ts";
