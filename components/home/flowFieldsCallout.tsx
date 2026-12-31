import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { FLOW_FIELDS_PATH } from "../../lib/flow-fields/share";
import { FlowPreview } from "../flowFields/flowPreview";

/** One quiet line under the home page's artworks that leads to /art/flow-fields. */
export function FlowFieldsCallout() {
  return (
    <Link
      href={FLOW_FIELDS_PATH}
      className="group inline-flex items-center gap-4 rounded-lg text-[hsl(var(--text-secondary))] transition-colors duration-300 hover:text-[hsl(var(--foreground))] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[hsl(var(--accent-tertiary))]"
    >
      <span className="relative block h-12 w-20 flex-shrink-0 overflow-hidden rounded-lg border border-[hsl(var(--border))]">
        {/* A crop from the middle of a larger piece: a whole one this small is only noise. */}
        <FlowPreview
          particleCount={120}
          className="absolute left-1/2 top-1/2 h-48 w-80 -translate-x-1/2 -translate-y-1/2 opacity-70 transition-opacity duration-300 group-hover:opacity-100"
        />
      </span>
      <span>Try audiovisual generative art experience live.</span>
      <ArrowRight
        aria-hidden
        className="h-4 w-4 flex-shrink-0 transition-transform duration-200 group-hover:translate-x-1"
      />
    </Link>
  );
}
