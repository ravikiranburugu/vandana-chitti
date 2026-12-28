export type Access = {
  role: "admin" | "staff";
  member_id: string | null;
};
export type Account = {
  user_id: string;
  role: "staff";
  member_id: string | null;
  name: string;
  identifier: string;
  active: boolean;
  login_type: "email" | "legacy_phone";
  created_at: string;
};
export {
  normalizeEmail,
  checkPassword,
} from "../supabase/functions/_shared/identity.ts";
