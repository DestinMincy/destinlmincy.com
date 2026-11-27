import { errorMessage } from "@/lib/errors";
import { after } from "next/server";

/**
 * Runs a notification after the response is sent (Unit 17 R9), so an email
 * can never fail or slow the action that triggered it. Inside a request
 * (server action, route handler) Next's `after()` holds the work until the
 * response is out; outside one (scripts, tests) it runs detached. Either way
 * every error is caught and logged, message only.
 *
 * Call it only after the database write succeeded.
 */
export function queueNotification(label: string, task: () => Promise<unknown>): void {
  const run = async (): Promise<void> => {
    try {
      await task();
    } catch (error: unknown) {
      console.error(
        `Notification failed (${label})`,
        errorMessage(error),
      );
    }
  };

  try {
    after(run);
  } catch {
    // `after` throws outside a request scope.
    void run();
  }
}
