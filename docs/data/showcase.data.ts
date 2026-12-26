// VitePress data loader: reads docs/data/showcase.yaml for the gallery page.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";

export interface ShowcaseEntry {
  name: string;
  description: string;
  links: { label: string; url: string }[];
  tags?: string[];
  screenshot?: string;
  author?: string;
}

declare const data: ShowcaseEntry[];
export { data };

export default {
  // Rebuild the page when the data file changes in `docs:dev`.
  watch: ["./showcase.yaml"],
  load(): ShowcaseEntry[] {
    const file = fileURLToPath(new URL("./showcase.yaml", import.meta.url));
    const entries = parse(readFileSync(file, "utf8")) as ShowcaseEntry[] | null;
    return Array.isArray(entries) ? entries : [];
  },
};
