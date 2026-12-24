import { z } from "zod";
import { PERMISSIONS, query, type SessionUser } from "./accounts";

const permissionIds = PERMISSIONS.map((p) => p.id) as string[];
export const PermissionsSchema = z.record(z.string(), z.boolean()).transform((value) =>
  Object.fromEntries(Object.entries(value).filter(([key]) => permissionIds.includes(key))));

export type AdminUserRow = {
  id: string; email: string; name: string; role: string; status: string; permissions: Record<string, boolean>;
  organization_id: string | null; organization_name: string | null; created_at: string; last_login_at: string | null;
};

export function listUsers(user: SessionUser): Promise<AdminUserRow[]> {
  const base = `select u.id, u.email, u.name, u.role, u.status, u.permissions, u.organization_id, o.name as organization_name, u.created_at, u.last_login_at
    from acct_users u left join acct_organizations o on o.id = u.organization_id`;
  return user.role === "superadmin"
    ? query<AdminUserRow>(`${base} order by o.name nulls first, u.role desc, u.name`)
    : query<AdminUserRow>(`${base} where u.organization_id = $1 order by u.role, u.name`, [user.organizationId]);
}
