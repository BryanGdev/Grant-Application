import { withWorkspace } from "./proposal-workspace-db";
import type { EncryptedCredential } from "./raisely";

export async function loadRaiselyConnection(tenantId: string) {
  return withWorkspace(tenantId, async (client) => {
    const result = await client.query<{ credential: unknown; raisely_organization_id: string; updated_at: Date }>(
      "select credential, raisely_organization_id, updated_at from acct_raisely_connections where tenant_id = $1", [tenantId],
    );
    return result.rows[0] ?? null;
  });
}

export async function saveRaiselyConnection(tenantId: string, credential: EncryptedCredential, organization: string) {
  return withWorkspace(tenantId, async (client) => {
    await client.query(
      "insert into acct_raisely_connections (tenant_id, credential, raisely_organization_id) values ($1, $2, $3) on conflict (tenant_id) do update set credential = excluded.credential, raisely_organization_id = excluded.raisely_organization_id, updated_at = now()",
      [tenantId, JSON.stringify(credential), organization],
    );
  });
}

export async function deleteRaiselyConnection(tenantId: string) {
  return withWorkspace(tenantId, async (client) => {
    await client.query("delete from acct_raisely_connections where tenant_id = $1", [tenantId]);
  });
}
