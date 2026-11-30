import type React from "react";

// The few Lucide icons (ISC licence) the coss components use, inline so the display doesn't load an icon library.
type IconProps = React.SVGProps<SVGSVGElement>;
const icon = (paths: string[]) => function Icon(props: IconProps): React.ReactElement {
  return <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
    {paths.map(d => <path key={d} d={d} />)}
  </svg>;
};

export const ChevronDownIcon = icon(["m6 9 6 6 6-6"]);
export const ChevronUpIcon = icon(["m18 15-6-6-6 6"]);
export const ChevronsUpDownIcon = icon(["m7 15 5 5 5-5", "m7 9 5-5 5 5"]);
export const Loader2Icon = icon(["M21 12a9 9 0 1 1-6.219-8.56"]);
