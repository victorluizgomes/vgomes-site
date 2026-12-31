import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { FLOW_FIELDS_PATH } from "../../lib/flow-fields/share";
import { FlowPreview } from "../flowFields/flowPreview";

/** A slim strip under the home page's artworks that leads to /art/flow-fields. */
export function FlowFieldsCallout() {
  return (
    <Link
      href={FLOW_FIELDS_PATH}
      className="group relative isolate flex min-h-[96px] items-center overflow-hidden rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] transition-colors duration-300 hover:border-[hsl(var(--accent-tertiary)/0.4)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[hsl(var(--accent-tertiary))]"
    >
      {/* The live piece stays clear of the text, so any colours it rolls leave the text readable. */}
      <div className="absolute inset-y-0 right-0 -z-10 w-1/4 md:w-2/5">
        <FlowPreview className="absolute inset-0 opacity-80" />
        <div
          className="absolute inset-0"
          style={{ background: "linear-gradient(to right, hsl(var(--background)), hsl(var(--background) / 0.1) 70%)" }}
        />
      </div>
      <div className="w-3/4 md:w-3/5 py-4 pl-5 pr-4 md:pl-6">
        <p className="font-display text-lg leading-tight text-[hsl(var(--foreground))] inline-flex items-center gap-2">
          Flow Fields
          <ArrowRight
            className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-1"
            style={{ color: "hsl(var(--accent-tertiary))" }}
          />
        </p>
        <p className="mt-1 text-sm text-[hsl(var(--foreground)/0.65)]">
          The Lucid Paths algorithm, running live with its own music.
        </p>
      </div>
    </Link>
  );
}
