import "server-only";
import { z } from "zod";

export const env = z
  .object({
    NEXT_PUBLIC_SUPABASE_URL: z.url(),
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(1),
    SUPABASE_SECRET_KEY: z.string().min(1),
    AI_GATEWAY_API_KEY: z.string().min(1),
    FIRECRAWL_API_KEY: z.string().min(1),
    FIRECRAWL_BACKUP_API_KEY: z.string().optional(),
  })
  .parse(process.env);
