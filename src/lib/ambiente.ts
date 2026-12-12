// Fotos de ambiente por defecto (Unsplash, licencia Unsplash). Ver PHOTO_CREDITS.md.
const u = (id: string, w: number, h: number) => `https://images.unsplash.com/${id}?fm=jpg&q=70&w=${w}&h=${h}&fit=crop&crop=entropy`;

export const AMBIENTE = [
  { src: u("photo-1582771498000-8ad44e6c84db", 700, 900), alt: "Barbero tatuado terminando un corte con brocha" },
  { src: u("photo-1705976063599-39e79ab87bb1", 600, 440), alt: "Arreglo de barba con máquina" },
  { src: u("photo-1521572267360-ee0c2909d518", 600, 440), alt: "Cliente con barba recién arreglada" },
];

/** Portada de la página de inicio de la app. */
export const HOME_HERO = u("photo-1599351431202-1e0f0137899a", 1200, 1600);
