import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { FLOW_FIELDS_PATH } from "../../lib/flow-fields/share";
import { FlowPreview } from "../flowFields/flowPreview";

/** A slim strip above the gallery that leads to /art/flow-fields. */
export function FlowFieldsBanner() {
  return (
    <Link
      href={FLOW_FIELDS_PATH}
      className="group relative isolate flex min-h-[88px] items-center overflow-hidden rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--surface))] transition-colors duration-300 hover:border-[hsl(var(--accent-tertiary)/0.4)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[hsl(var(--accent-tertiary))]"
    >
      {/* Pieces can be neon or pure white, so the live one stays clear of the text. */}
      <div className="absolute inset-y-0 right-0 -z-10 w-1/4 md:w-1/3">
        <FlowPreview className="absolute inset-0 opacity-70 transition-opacity duration-300 group-hover:opacity-100" />
        <div
          className="absolute inset-0"
          style={{ background: "linear-gradient(to right, hsl(var(--surface)), hsl(var(--surface) / 0) 70%)" }}
        />
      </div>
      <div className="w-3/4 py-4 pl-5 pr-3 md:w-2/3 md:pl-6">
        <h2 className="inline-flex items-center gap-2 font-display text-xl leading-tight text-[hsl(var(--foreground))]">
          Flow Fields
          <ArrowRight
            aria-hidden
            className="h-4 w-4 text-[hsl(var(--accent-tertiary))] transition-transform duration-200 group-hover:translate-x-1"
          />
        </h2>
        <p className="mt-1 text-sm text-[hsl(var(--foreground)/0.65)]">
          Playground using my audiovisual algorithm for Lucid Paths
        </p>
      </div>
    </Link>
  );
}
