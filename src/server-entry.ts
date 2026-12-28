import { defineServerEntry } from "nitro";
import { backupLimit, formOverhead } from "./features/admin/server/limits";

export default defineServerEntry({
  maxRequestBodySize: backupLimit + formOverhead,
});
