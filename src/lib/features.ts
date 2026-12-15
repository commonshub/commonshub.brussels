/**
 * Feature flags, read from the environment on the server at request time.
 * A flag is on only when its variable is exactly "true".
 */
const on = (name: string) => process.env[name] === "true";

export const features = {
  /**
   * "Balances by project" on /finance and in finance.md. Off until the
   * per-project data reconciles; set FEATURE_PROJECT_BALANCES=true to show it.
   */
  projectBalances: () => on("FEATURE_PROJECT_BALANCES"),
};
