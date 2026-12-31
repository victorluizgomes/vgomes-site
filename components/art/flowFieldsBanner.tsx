import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { FLOW_FIELDS_PATH } from "../../lib/flow-fields/share";
import { FlowPreview } from "../flowFields/flowPreview";

const shade = (alpha: number) => `hsl(var(--background) / ${alpha})`;

/** The way into /art/flow-fields from the art page: a live piece with a title over it. */
export function FlowFieldsBanner() {
  return (
    <Link
      href={FLOW_FIELDS_PATH}
      className="group relative isolate flex h-[380px] md:h-[320px] items-end md:items-center overflow-hidden rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--surface))] transition-colors duration-300 hover:border-[hsl(var(--accent-tertiary)/0.5)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[hsl(var(--accent-tertiary))]"
    >
      <FlowPreview className="absolute inset-0 -z-20" />
      {/* Pieces can be neon or pure white, so the shade is near solid wherever there is text. */}
      <div
        className="absolute inset-0 -z-10 md:hidden"
        style={{ background: `linear-gradient(to top, ${shade(0.94)} 0%, ${shade(0.88)} 62%, ${shade(0.1)} 92%)` }}
      />
      <div
        className="absolute inset-0 -z-10 hidden md:block"
        style={{ background: `linear-gradient(to right, ${shade(0.94)} 0%, ${shade(0.88)} 52%, ${shade(0.1)} 82%)` }}
      />
      <div className="p-6 md:w-1/2 md:p-10">
        <h2 className="font-display text-4xl md:text-5xl text-[hsl(var(--foreground))]">Flow Fields</h2>
        <p className="mt-4 max-w-md text-base leading-relaxed text-[hsl(var(--foreground)/0.8)]">
          The algorithm behind Lucid Paths, now running live and writing its own music.
        </p>
        <span className="mt-6 inline-flex items-center gap-2 rounded-full bg-[hsl(var(--accent-tertiary))] px-5 py-2.5 text-sm font-semibold text-[hsl(var(--background))]">
          Enter Flow Fields
          <ArrowRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-1" />
        </span>
      </div>
    </Link>
  );
}
