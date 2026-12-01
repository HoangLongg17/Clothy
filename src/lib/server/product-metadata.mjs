import "server-only";

function productDescription({ name, brand, description, metaDescription }) {
  const source = metaDescription?.trim() || `${name} của ${brand}. ${description || ""}`;
  let text = source.normalize("NFC").trim().replace(/\s+/gu, " ");
  if (Array.from(text).length < 50) {
    text += ` Xem hình ảnh, giá và bảng kích cỡ của ${name} tại CLOTHY.`;
  }
  const characters = Array.from(text);
  if (characters.length <= 160) return text;
  const prefix = characters.slice(0, 159);
  const space = prefix.lastIndexOf(" ");
  return (space >= 50 ? prefix.slice(0, space) : prefix).join("").trimEnd() + "…";
}

function siteOrigin(env) {
  const configured = URL.canParse(env.SITE_ORIGIN) ? new URL(env.SITE_ORIGIN) : null;
  const loopback = ["localhost", "127.0.0.1", "[::1]"];
  if (configured?.protocol === "https:" && !loopback.includes(configured.hostname)) return configured.origin;
  if (env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${env.VERCEL_PROJECT_PRODUCTION_URL}`;
  // A hosted preview without production settings must not advertise localhost.
  if (env.VERCEL === "1") return null;
  if (configured && ["http:", "https:"].includes(configured.protocol)) return configured.origin;
  return `http://localhost:${env.PORT || 3000}`;
}

export function productMetadata(product, env = process.env) {
  const metadata = { title: product.name, description: productDescription(product) };
  const origin = siteOrigin(env);
  if (origin) metadata.alternates = { canonical: new URL("/san-pham/" + product.id, origin).href };
  return metadata;
}
