import { defineSchema } from "convex/server";
import { authTables } from "@convex-dev/auth/server";
import { gameTables } from "./gameSchema";
import { historyTables } from "./historySchema";
import { socialTables } from "./socialSchema";
import { raceTables } from "./raceSchema";

export default defineSchema({
  ...authTables,
  ...gameTables,
  ...historyTables,
  ...socialTables,
  ...raceTables,
});
