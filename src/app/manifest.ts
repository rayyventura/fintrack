import type { MetadataRoute } from "next";

/** Web app manifest: lets fintrack be installed to the home screen as an app. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "fintrack",
    short_name: "fintrack",
    description: "Controle de finanças pessoais, por Rayane Ventura",
    lang: "pt-BR",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#000000",
    theme_color: "#000000",
    categories: ["finance", "productivity"],
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
