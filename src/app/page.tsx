import { Suspense } from "react";
import { StoreForm } from "@/features/research/store-form";
import { AppHeader } from "./app-header";

const EXAMPLES = [
  { label: "Loopy", url: "loopycases.com" },
  { label: "Allbirds", url: "allbirds.com" },
  { label: "Death Wish Coffee", url: "deathwishcoffee.com" },
];

/** Real ads this app made while testing, exported as-is. */
const SHOWCASE: { src: string; alt: string }[] = [];

/** After sign-in the visitor comes back with ?url= and research continues. */
async function Start({ searchParams }: { searchParams: PageProps<"/">["searchParams"] }) {
  const { url } = await searchParams;
  return <StoreForm initialUrl={typeof url === "string" ? url : undefined} examples={EXAMPLES} />;
}

export default function Home({ searchParams }: PageProps<"/">) {
  return (
    <>
      <AppHeader />
      <main className="mx-auto flex max-w-5xl flex-col items-center px-6 pt-20 pb-24 text-center">
        <p className="text-xs font-medium uppercase tracking-[0.25em] text-signal">Your AI creative director</p>
        <h1 className="mt-5 text-5xl font-semibold leading-[1.02] tracking-tight sm:text-7xl">
          Great products deserve
          <br />
          great ads.
        </h1>
        <p className="mt-6 max-w-md text-lg text-subtle">From your storefront to campaign-ready creatives in minutes.</p>
        <Suspense fallback={<StoreForm examples={EXAMPLES} />}>
          <Start searchParams={searchParams} />
        </Suspense>
        {SHOWCASE.length > 0 && (
          <div className="mt-20 flex items-end justify-center gap-6">
            {SHOWCASE.map((ad, i) => (
              <img
                key={ad.src}
                src={ad.src}
                alt={ad.alt}
                width={216}
                height={384}
                className={`w-40 rounded-2xl border border-line shadow-xl sm:w-52 ${i === 1 ? "-translate-y-6" : ""}`}
              />
            ))}
          </div>
        )}
        <p className="mt-16 text-sm text-subtle">Your products. Your brand. Your ads.</p>
      </main>
    </>
  );
}
