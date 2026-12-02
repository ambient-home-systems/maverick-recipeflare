import { Globe } from "lucide-react";
import { useState } from "react";
import { Button } from "../../ui/Button";
import { TextField } from "../../ui/Field";
import { Notice } from "../../ui/Notice";

/**
 * How starting one site's import went: under way, started, or refused with
 * why. Nothing is fetched from a site before the cook presses Import.
 */
export type SiteOutcome = { started: true } | { started: false; problem: string };

type Row = { address: string; busy: boolean; outcome?: SiteOutcome };

/**
 * The websites a video's post names ("Recipe on holmescooking.com"), offered
 * as imports of their own (docs/phase-3-plan.md §4.4). Each address is in a
 * box the cook can correct, since a post can run a site's name into other
 * words; pressing Import starts an ordinary link import, which has its own review.
 */
export function NamedSites({
  sites,
  onImport,
  leading = false,
}: {
  sites: string[];
  onImport: (url: string) => Promise<SiteOutcome>;
  /** True when the video gave no recipe, so the site is the best way on. */
  leading?: boolean;
}) {
  const [rows, setRows] = useState<Row[]>(() => sites.map((address) => ({ address, busy: false })));
  const change = (index: number, next: Partial<Row>) =>
    setRows((all) => all.map((row, at) => (at === index ? { ...row, ...next } : row)));

  async function start(index: number) {
    const row = rows[index];
    if (!row || row.busy) {
      return;
    }
    change(index, { busy: true, outcome: undefined });
    const outcome = await onImport(row.address.trim());
    change(index, { busy: false, outcome });
  }

  return (
    <section aria-labelledby="named-sites" className="border-b border-rule px-4 py-4">
      <h2 id="named-sites" className="flex items-center gap-2 font-bold">
        <Globe aria-hidden="true" size="1.125rem" className="flex-none" />
        {rows.length === 1 ? "The post names a website" : "The post names websites"}
      </h2>
      <p className="mt-1">
        {leading
          ? "The recipe may be there in full. Import the page and it gets its own review; check the address first, since a post can run a site's name into other words."
          : "Its page may have the recipe in full. Import it and it gets its own review beside this one; check the address first."}
      </p>
      <ul className="mt-2 flex flex-col gap-3">
        {rows.map((row, index) => (
          <li key={sites[index]} className="flex flex-col gap-2">
            <div className="flex flex-wrap items-end gap-3">
              <TextField
                label={rows.length === 1 ? "Website" : `Website ${index + 1}`}
                type="url"
                inputMode="url"
                value={row.address}
                onChange={(address) => change(index, { address, outcome: undefined })}
                className="min-w-[14rem] flex-1"
              />
              <Button
                variant="quiet"
                busy={row.busy}
                disabled={row.outcome?.started === true || row.address.trim() === ""}
                onClick={() => void start(index)}
              >
                Import this page
              </Button>
            </div>
            {row.outcome?.started ? (
              <Notice>Importing it. It is in the list, and gets its own review.</Notice>
            ) : row.outcome ? (
              <Notice problem>{row.outcome.problem}</Notice>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
