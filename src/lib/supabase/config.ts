export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
/** Without both values the app runs in local mode and shows no account features. */
export const cloudConfigured = SUPABASE_URL !== "" && SUPABASE_ANON_KEY !== "";
export const RECEIPT_BUCKET = "receipts";
