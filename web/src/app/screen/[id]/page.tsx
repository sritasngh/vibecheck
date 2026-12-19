import { Suspense } from "react";
import { ScreenApp } from "./screen-app";

export const metadata = { title: "Screening round · vibecheck" };

async function Session({ params }: { params: PageProps<"/screen/[id]">["params"] }) {
  const { id } = await params;
  return <ScreenApp id={id} />;
}

export default function ScreenPage(props: PageProps<"/screen/[id]">) {
  return (
    <Suspense fallback={<main className="mx-auto max-w-2xl px-6 py-24 text-center text-stone-500">Loading your screening round…</main>}>
      <Session params={props.params} />
    </Suspense>
  );
}
