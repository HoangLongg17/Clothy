import CatalogListing from "@/components/catalog-listing";

export default async function CategoryPage({ params, searchParams }) {
  const { slug } = await params;
  return <CatalogListing slug={slug} searchParams={searchParams} />;
}
