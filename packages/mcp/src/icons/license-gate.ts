import type { IconLicensePolicy, IconLicenseRequest, IconsFile } from "@design-agent/rules";
import { iconLicenseHash } from "../guardrails-hash.js";
import type { DesignStore } from "../storage.js";

export type LicenseGate =
  | { ok: true; status: NonNullable<IconsFile["licenseStatus"]>; obligations: string[] }
  | { ok: false; error: string; instruction: string };

/**
 * Applies a license policy: permissive and attribution licenses pass; anything
 * else passes only once the user approved this exact request at the
 * icon-license gate. A pending request is written for the canvas.
 */
export async function licenseGate(
  store: DesignStore,
  policy: IconLicensePolicy,
  request: IconLicenseRequest,
  messages: { declined: string; declinedFix: string; pending: string }
): Promise<LicenseGate> {
  if (policy.status !== "approval") return { ok: true, status: policy.status, obligations: policy.obligations };
  const hash = iconLicenseHash(request);
  const reviews = (await store.readComments()).reviews;
  const latest = [...reviews].reverse().find((r) => r.gate === "icon-license" && r.status === "submitted" && r.subjectHash === hash);
  if (latest?.decision === "approved") return { ok: true, status: "approved", obligations: policy.obligations };
  if (latest?.decision === "changes") return { ok: false, error: messages.declined, instruction: messages.declinedFix };
  const pending = await store.readIconLicenseRequest();
  if (!pending || iconLicenseHash(pending) !== hash) await store.writeIconLicenseRequest(request);
  return {
    ok: false,
    error: messages.pending,
    instruction: 'Call await_review with gate "icon-license"; the request is on the canvas Icons board. Call again once it is approved, or pick another.',
  };
}
