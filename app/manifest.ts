import type { MetadataRoute } from "next";

/**
 * Home-screen app on the phone: "Sur l'écran d'accueil" in Safari gives a NIKKA
 * icon that opens full screen, straight on the storyboard.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "NIKKA",
    short_name: "NIKKA",
    description: "Préproduction de films par génération image/vidéo",
    start_url: "/storyboard",
    scope: "/",
    display: "standalone",
    background_color: "#0d0d0d",
    theme_color: "#0d0d0d",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
