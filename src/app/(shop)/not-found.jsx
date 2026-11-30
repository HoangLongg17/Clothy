import { EmptyState } from "@/components/shop-ui";

export default function NotFound() {
  return <div className="shell"><EmptyState title="Không tìm thấy trang này" href="/danh-muc" action="Xem tất cả sản phẩm">
    Danh mục hoặc sản phẩm này hiện chưa được công bố.
  </EmptyState></div>;
}
