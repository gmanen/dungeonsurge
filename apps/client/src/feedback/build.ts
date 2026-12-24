/** Which build this is: the commit it was made from (vite.config.ts). */
declare const __BUILD__: string | undefined;

export const BUILD: string = typeof __BUILD__ === "string" ? __BUILD__ : "dev";
