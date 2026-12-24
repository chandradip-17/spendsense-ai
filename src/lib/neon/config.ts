/**
 * Set by next.config.ts when every Neon variable is present. Without them the
 * app runs in local mode and shows no account features.
 */
export const cloudConfigured = process.env.ACCOUNTS_ENABLED === "on";
