import { Metadata } from "next";
import Container from "@/components/layout/Container";
import { Title } from "@/components/layout/TextHeadingComponents";

// Placeholder for the chain list linked from the alternative side nav (Shift+4).
// Kept out of search results and the sitemap until it has real content.
export const metadata: Metadata = {
  title: "Chain List",
  robots: { index: false, follow: false },
};

export default function ChainListPage() {
  return (
    <Container className="flex flex-col gap-y-[15px] pt-[45px] md:pt-[30px]">
      <Title title="Chain List" icon="gtp-chain" as="h1" bookmarkable={false} />
      <p className="text-md text-color-text-secondary">This page is a placeholder. The chain list is coming soon.</p>
    </Container>
  );
}
