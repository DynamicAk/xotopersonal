import { Bricolage_Grotesque, Figtree } from "next/font/google";

// Bricolage Grotesque: chunky, a little quirky, for headings. Figtree: friendly and clear, for everything else.
const display = Bricolage_Grotesque({ variable: "--font-display", subsets: ["latin"] });
const body = Figtree({ variable: "--font-body", subsets: ["latin"] });

export const fonts = `${display.variable} ${body.variable}`;
