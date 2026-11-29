/* The car model is licensed CC BY 4.0, which asks for the author's
   name, a link to the licence and a note of what was changed. Shown
   wherever the car is: the home page's finale and the auth pages
   (the README carries it too). */

const SOURCE = "https://sketchfab.com/3d-models/new-f1-car-2026-new-car-a5bd945a823e43ea958edb930548bd3b";
const LICENCE = "https://creativecommons.org/licenses/by/4.0/";

const LINK =
  "pointer-events-auto underline decoration-white/25 underline-offset-2 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";

export default function ModelCredit({ className = "", ...rest }) {
  return (
    <p className={`text-[0.6875rem] leading-snug text-white/50 ${className}`} {...rest}>
      3D car by{" "}
      <a href={SOURCE} target="_blank" rel="noreferrer" className={LINK}>
        Abu Saif
      </a>{" "}
      (Sketchfab),{" "}
      <a href={LICENCE} target="_blank" rel="license noreferrer" className={LINK}>
        CC BY 4.0
      </a>
      , mesh optimised
    </p>
  );
}
