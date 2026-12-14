import { validateInvitationAddress, type InvitationAddress } from "./invitation.ts";
import { keyedInvitationHash } from "./invitation-crypto.ts";

export const EDITABLE_ADDRESS_FIELDS = ["country", "cep", "street", "number", "complement", "neighborhood", "city", "state"] as const;

// Never accept a name, ID, or administrative metadata from address edit inputs.
export function validateAddressEdit(original: InvitationAddress, input: Record<string, unknown>) {
  const fields: Record<string, unknown> = {};
  for (const field of EDITABLE_ADDRESS_FIELDS) fields[field] = input[field];
  const validated = validateInvitationAddress({ ...fields, fullName: original.fullName });
  if (validated.success) validated.data.fullName = original.fullName;
  return validated;
}

// A non-sensitive, keyed revision token. The IV itself stays on the server.
export function addressRevision(id: string, iv: string) {
  return keyedInvitationHash("admin-address-revision", `${id}:${iv}`);
}
