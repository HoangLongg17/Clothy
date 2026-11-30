import CatalogListing from "@/components/catalog-listing";

export const metadata = { title: "Tìm kiếm sản phẩm" };
export default function SearchPage({ searchParams }) {
  return <CatalogListing searchParams={searchParams} search />;
}
