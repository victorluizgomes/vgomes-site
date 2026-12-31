/** Under the stage: what this is, where it comes from, and a few pieces from 2021. */
import { ArrowUpRight, Play } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { ReactNode, useState } from "react";
import type { ArtPropertiesInterface } from "../../model/art.interface";
import { FOCUS } from "./controlPanel";

const LINK = `underline decoration-[hsl(var(--accent-tertiary)/0.5)] underline-offset-4 transition-colors text-[hsl(var(--foreground))] hover:text-[hsl(var(--accent-tertiary))] rounded-sm ${FOCUS}`;

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-t border-[hsl(var(--border))] py-8 md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] md:gap-10 md:py-10">
      <h3 className="mb-3 font-display text-xl text-[hsl(var(--foreground))] md:text-2xl">{title}</h3>
      <div className="max-w-2xl space-y-4 text-[hsl(var(--text-secondary))]">{children}</div>
    </section>
  );
}

/** A still that plays its clip while the mouse is on it, or after a tap. Nothing is downloaded before. */
function Clip({ art }: { art: ArtPropertiesInterface }) {
  const [hovered, setHovered] = useState(false);
  const [pinned, setPinned] = useState(false);
  return (
    <figure>
      <button
        type="button"
        aria-pressed={pinned}
        aria-label={`Play the clip of ${art.name}`}
        onPointerEnter={(e) => { if (e.pointerType === "mouse") setHovered(true); }}
        onPointerLeave={() => setHovered(false)}
        onClick={() => setPinned((p) => !p)}
        className={`relative block aspect-square w-full overflow-hidden rounded border border-[hsl(var(--border))] ${FOCUS}`}
      >
        <Image src={art.cover!} alt={`${art.name}, a square of coloured paths`} fill sizes="(max-width: 767px) 50vw, 270px" quality={90} className="object-cover" />
        {hovered || pinned ? (
          <video src={art.link} autoPlay muted loop playsInline className="absolute inset-0 h-full w-full object-cover" />
        ) : (
          <span className="absolute bottom-2 right-2 flex h-7 w-7 items-center justify-center rounded-full bg-[hsl(var(--background))] text-[hsl(var(--foreground))]">
            <Play size={12} aria-hidden fill="currentColor" />
          </span>
        )}
      </button>
      <figcaption className="mt-2 font-mono text-xs text-[hsl(var(--text-secondary))]">{art.name}</figcaption>
    </figure>
  );
}

export function FlowFieldsStory({ originals }: { originals: ArtPropertiesInterface[] }) {
  return (
    <div className="mx-auto max-w-6xl px-6 pt-20 md:pt-28">
      <h2 className="mb-10 font-display text-3xl text-[hsl(var(--foreground))] md:text-4xl">The story</h2>

      <Section title="What a flow field is">
        <p>
          Picture a grid laid over the canvas, with an invisible arrow in every cell. Each particle reads the arrow
          it stands on, turns a little towards it, moves, and leaves a trail. Neighbouring arrows point in similar
          directions, so the trails bend together like currents in water.
        </p>
      </Section>

      <Section title="Made for Lucid Paths">
        <p>
          This algorithm was made for <Link href="/projects/lucid-paths" className={LINK}>Lucid Paths</Link>, 1,000
          generative audiovisual pieces from 2021. Some of them are in the <Link href="/art" className={LINK}>art gallery</Link>,
          and the collection has its own site at{" "}
          <a href="https://lucidpaths.com" target="_blank" rel="noreferrer" className={LINK}>
            lucidpaths.com<ArrowUpRight size={14} aria-hidden className="ml-0.5 inline" />
          </a>.
          The rules and the odds here are the same. The canvas is larger and holds more particles.
        </p>
        <div className="grid grid-cols-2 gap-4 pt-2">
          {originals.map((art) => <Clip key={art.link} art={art} />)}
        </div>
        <p>
          <a href="https://opensea.io/collection/lucid-paths" target="_blank" rel="noreferrer" className={LINK}>
            Explore the 1,000 original pieces on OpenSea<ArrowUpRight size={14} aria-hidden className="ml-0.5 inline" />
          </a>
        </p>
      </Section>

      <Section title="How motion becomes music">
        <p>
          A few particles play the melody. Their height on the canvas is the pitch, and a sharp turn plays a note.
          The field as a whole conducts the rest: how it moves sets how full the drums are and how bright the synths sound.
        </p>
        <p>
          In 2021 the picture and the music were generated separately and joined afterwards. Here one drives the other.
        </p>
      </Section>

      <Section title="Where the sound comes from">
        <p>
          There are no recordings on this page. The sound is synthesized live in your browser with{" "}
          <a href="https://phyzome.com" target="_blank" rel="noreferrer" className={LINK}>
            PHYZOME<ArrowUpRight size={14} aria-hidden className="ml-0.5 inline" />
          </a>, a synthesizer that turns a written score into audio.
        </p>
        <p className="font-mono text-xs">
          <a href="/flow-fields/PHYZOME-LICENSES.txt" className={LINK}>PHYZOME licences</a>
        </p>
      </Section>
    </div>
  );
}
