import { Suspense } from "react";
import { ReviewApp } from "./review-app";

export const metadata = { title: "Screening review · vibecheck" };

async function Review({ params }: { params: PageProps<"/screening/[reviewId]">["params"] }) {
  const { reviewId } = await params;
  return <ReviewApp reviewId={reviewId} />;
}

export default function ReviewPage(props: PageProps<"/screening/[reviewId]">) {
  return (
    <Suspense fallback={<main className="mx-auto max-w-4xl px-6 py-24 text-center text-stone-500">Loading…</main>}>
      <Review params={props.params} />
    </Suspense>
  );
}
