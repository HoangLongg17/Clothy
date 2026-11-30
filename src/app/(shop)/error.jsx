"use client";

export default function ShopError({ retry }) {
  return (
    <section className="shell empty-state" role="alert">
      <h1>Chưa thể tải cửa hàng</h1>
      <p>Kết nối đến dữ liệu sản phẩm bị gián đoạn. Bạn có thể thử lại.</p>
      <button className="button" onClick={retry}>Thử lại</button>
    </section>
  );
}
