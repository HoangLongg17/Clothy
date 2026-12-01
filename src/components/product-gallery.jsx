"use client";

import { useState } from "react";
import Image from "next/image";
import { ProductPhoto } from "./shop-ui";

export default function ProductGallery({ images }) {
  const [index, select] = useState(0);
  const photo = images[index] ?? images[0];
  return <figure className="product-gallery">
    <ProductPhoto product={{ image: photo }} slot="detail" />
    {images.length > 1 && <div className="gallery-thumbnails" role="group" aria-label="Ảnh sản phẩm">
      {images.map((image, i) => <button type="button" key={i} aria-label={`Xem ảnh ${i + 1} · ${image.alt}`}
        aria-pressed={photo === image} onClick={() => select(i)}>
        <Image src={"/images/" + image.file} alt="" width={64} height={54} unoptimized />
      </button>)}
    </div>}
    <figcaption>{photo.alt}</figcaption>
  </figure>;
}
