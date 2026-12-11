import "server-only";

import { z } from "zod";
import { ENV_KEYS } from "@/lib/env";

const operatorDetails = z.object({
  operator: z.string().trim().min(1),
  email: z.email(),
});

export function comparePrivacyContact() {
  const details = operatorDetails.safeParse({
    operator: process.env[ENV_KEYS.comparePrivacyOperator],
    email: process.env[ENV_KEYS.comparePrivacyContact]?.trim(),
  });
  return details.success ? details.data : null;
}

export function comparePrivacyEffectiveDate() {
  const date = z.iso
    .date()
    .safeParse(process.env[ENV_KEYS.comparePrivacyEffectiveDate]?.trim());
  return date.success ? date.data : null;
}
