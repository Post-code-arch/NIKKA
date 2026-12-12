/**
 * Once per Next.js server instance: starts the job poller and, on macOS, announces
 * nikka.local on the Wi-Fi so the phone opens NIKKA without going through the Mac.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { ensurePoller } = await import("@/lib/jobs/poller");
    ensurePoller();
    const { startBonjour } = await import("@/lib/network/bonjour");
    startBonjour();
  }
}
