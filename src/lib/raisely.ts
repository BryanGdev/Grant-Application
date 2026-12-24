import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { z } from "zod";

const Credential = z.object({ version: z.literal(1), iv: z.string(), tag: z.string(), ciphertext: z.string() }).strict();
export type EncryptedCredential = z.infer<typeof Credential>;

export class RaiselyError extends Error {
  constructor(message: string, public status = 503) { super(message); }
}

function encryptionKey(): Buffer {
  const value = process.env.RAISELY_ENCRYPTION_KEY;
  if (!value || !/^[A-Za-z0-9+/]{43}=$/.test(value)) throw new RaiselyError("Raisely encryption is not configured. Contact your platform administrator.");
  const key = Buffer.from(value, "base64");
  if (key.length !== 32 || key.toString("base64") !== value) throw new RaiselyError("Raisely encryption is not configured. Contact your platform administrator.");
  return key;
}

export function encryptRaiselyKey(token: string, tenantId: string): EncryptedCredential {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  cipher.setAAD(Buffer.from(`raisely:v1:${tenantId}`));
  const ciphertext = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
  return { version: 1, iv: iv.toString("base64"), tag: cipher.getAuthTag().toString("base64"), ciphertext: ciphertext.toString("base64") };
}

export function decryptRaiselyKey(value: unknown, tenantId: string): string {
  try {
    const stored = Credential.parse(value);
    const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(stored.iv, "base64"));
    decipher.setAAD(Buffer.from(`raisely:v1:${tenantId}`));
    decipher.setAuthTag(Buffer.from(stored.tag, "base64"));
    return Buffer.concat([decipher.update(Buffer.from(stored.ciphertext, "base64")), decipher.final()]).toString("utf8");
  } catch (error) {
    if (error instanceof RaiselyError) throw error;
    throw new RaiselyError("The saved Raisely key could not be decrypted. Ask an administrator to reconnect.");
  }
}

const AuthResponse = z.object({
  data: z.object({ organisationUuid: z.string().min(1), isAdmin: z.boolean().optional() }),
  roles: z.array(z.string()).optional(),
});
const CampaignResponse = z.object({
  data: z.array(z.object({
    uuid: z.string().min(1), organisationUuid: z.string().min(1), name: z.string().min(1),
    status: z.string().nullable().optional(), mode: z.string().nullable().optional(), url: z.string().nullable().optional(),
  })),
});

async function raiselyGet(path: "/authenticate" | "/campaigns?private=true&limit=100", token: string): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(`https://api.raisely.com/v3${path}`, {
      method: "GET", headers: { authorization: `Bearer ${token}`, accept: "application/json" },
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw new RaiselyError("Could not reach Raisely. Try again later.");
  }
  if (response.status === 401 || response.status === 403) throw new RaiselyError("Raisely rejected the key or access. Check the key and permissions.", 400);
  if (response.status === 429) throw new RaiselyError("Raisely is rate limiting requests. Try again later.");
  if (!response.ok) throw new RaiselyError("Raisely could not complete the request. Try again later.");
  const reader = response.body?.getReader();
  if (!reader) throw new RaiselyError("Raisely returned an empty response.");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 1_000_000) { await reader.cancel(); throw new RaiselyError("Raisely returned a response that is too large."); }
      chunks.push(value);
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch (error) {
    if (error instanceof RaiselyError) throw error;
    throw new RaiselyError("Raisely returned an unreadable response.");
  }
}

export async function authenticateRaisely(token: string): Promise<string> {
  const parsed = AuthResponse.safeParse(await raiselyGet("/authenticate", token));
  if (!parsed.success || !(parsed.data.data.isAdmin || parsed.data.roles?.includes("ORG_ADMIN"))) {
    throw new RaiselyError("Raisely did not confirm an organization administrator and organization for this key.", 400);
  }
  return parsed.data.data.organisationUuid;
}

export async function getRaiselyCampaigns(token: string, expectedOrganization: string) {
  const organization = await authenticateRaisely(token);
  if (organization !== expectedOrganization) throw new RaiselyError("The Raisely organization has changed. An administrator must reconnect.", 409);
  const parsed = CampaignResponse.safeParse(await raiselyGet("/campaigns?private=true&limit=100", token));
  if (!parsed.success) throw new RaiselyError("Raisely returned campaign data in an unexpected format.");
  return parsed.data.data.filter((campaign) => campaign.organisationUuid === organization).map(({ uuid, name, status, mode, url }) => ({
    uuid, name, status: status ?? null, mode: mode ?? null,
    url: url && z.url({ protocol: /^https?$/ }).safeParse(url).success ? url : null,
  }));
}
