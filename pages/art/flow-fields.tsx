import type { GetStaticProps } from "next";
import Head from "next/head";
import { FlowFieldsStory } from "../../components/flowFields/flowFieldsStory";
import { Studio, STUDIO_WIDTH } from "../../components/flowFields/studio";
import type { ArtPropertiesInterface } from "../../model/art.interface";
import artworks from "../../model/artworks.json";

const PAGE_URL = "https://www.vgomes.co/art/flow-fields";
const TITLE = "Flow Fields | Victor Gomes";
const DESCRIPTION =
  "Generative art that plays its own music. Particles follow a flow field, and their motion writes electronic music live in your browser.";

export default function FlowFields({ originals }: { originals: ArtPropertiesInterface[] }) {
  return (
    <div className="min-h-screen pb-16 pt-6 sm:pt-20">
      <Head>
        <title>{TITLE}</title>
        <meta name="description" content={DESCRIPTION} />
        <link rel="canonical" href={PAGE_URL} />
        <meta name="robots" content="index, follow" key="robots" />
        <meta property="og:title" content={TITLE} key="og:title" />
        <meta property="og:description" content={DESCRIPTION} key="og:description" />
        <meta property="og:url" content={PAGE_URL} key="og:url" />
        <meta property="twitter:title" content={TITLE} key="twitter:title" />
        <meta property="twitter:description" content={DESCRIPTION} key="twitter:description" />
        <meta property="twitter:url" content={PAGE_URL} key="twitter:url" />
      </Head>

      <div className="md:px-6">
        <header className="mx-auto mb-5 w-full px-4 md:px-0" style={{ maxWidth: STUDIO_WIDTH }}>
          <p
            className="inline-flex items-center gap-2 font-mono text-xs uppercase tracking-widest"
            style={{ color: "hsl(var(--accent-tertiary))" }}
          >
            <span style={{ transform: "translateY(-1px)", display: "inline-block" }}>◆</span> Generative art
          </p>
          <div className="md:flex md:items-baseline md:gap-6">
            <h1 className="whitespace-nowrap font-display text-4xl leading-tight text-[hsl(var(--foreground))] md:text-5xl">
              Flow Fields<span className="text-[hsl(var(--accent-tertiary))]">.</span>
            </h1>
            <p className="mt-1 text-[hsl(var(--text-secondary))]">
              Particles draw the picture, and their motion writes the music.
            </p>
          </div>
        </header>
        <Studio />
      </div>

      <FlowFieldsStory originals={originals} />
    </div>
  );
}

export const getStaticProps: GetStaticProps = () => {
  const categories = artworks as unknown as Record<string, ArtPropertiesInterface[]>[];
  const generative = categories.find((c) => c.generative)?.generative ?? [];
  // The first entry is the placeholder shown before the pieces were revealed.
  return { props: { originals: generative.filter((art) => !art.name.includes("Unrevealed")) } };
};
