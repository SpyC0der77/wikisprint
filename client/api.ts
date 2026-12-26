import { ConvexReactClient } from "convex/react";
export { useQuery, useMutation, useAction } from "convex/react";
export { api } from "../convex/_generated/api";

export const convex = new ConvexReactClient(import.meta.env.PUBLIC_CONVEX_URL);
