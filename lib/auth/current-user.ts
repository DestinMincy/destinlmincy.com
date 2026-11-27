import { currentUser } from "@clerk/nextjs/server";
import { cache } from "react";

/**
 * The signed-in Clerk user, fetched once per request however many layouts,
 * pages and helpers ask for it.
 */
export const getCurrentUser = cache(() => currentUser());
