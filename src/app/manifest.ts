import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "CampusPulse College",
    short_name: "CampusPulse",
    description: "College attendance portal for students, teachers and administration.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#f4f7fc",
    theme_color: "#315fe8",
    orientation: "any",
    icons: [
      { src: "/campuspulse-icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }
    ]
  };
}
