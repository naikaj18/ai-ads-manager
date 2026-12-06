export type ProductImage = { src: string; width?: number; height?: number };

export type StoreProduct = {
  externalId: string;
  title: string;
  description: string | null;
  url: string | null;
  productType: string | null;
  tags: string[];
  price: number | null;
  compareAtPrice: number | null;
  available: boolean;
  images: ProductImage[];
};

export const stripHtml = (html: string) =>
  html.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
