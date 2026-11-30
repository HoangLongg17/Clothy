import CatalogListing from "@/components/catalog-listing";

export const metadata = { title: "Tất cả sản phẩm" };
export default function AllProductsPage({ searchParams }) {
  return <CatalogListing searchParams={searchParams} />;
}
