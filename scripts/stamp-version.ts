import { version } from "../package.json";
await Bun.write(".output/VERSION", `${version}\n`);
