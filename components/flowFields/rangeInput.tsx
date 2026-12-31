import type { CSSProperties, InputHTMLAttributes } from "react";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "onChange" | "value"> & {
  value: number;
  min: number;
  max: number;
  onValue: (value: number) => void;
  /** Violet fill: the visitor set this one. */
  marked?: boolean;
};

/** A real range input drawn as a hairline with a small round thumb. 44px tall for thumbs, 24px with a mouse. */
export function RangeInput({ value, min, max, onValue, marked, className = "", ...rest }: Props) {
  const share = (value - min) / (max - min);
  const color = marked ? "hsl(var(--accent-tertiary))" : "hsl(var(--text-secondary))";
  const style = {
    // Hard stop at the middle of the 14px thumb: the filled part of the track.
    "--track": `linear-gradient(to right, ${color} calc(7px + ${share} * (100% - 14px)), hsl(var(--text-secondary) / 0.28) 0)`,
    "--thumb": marked ? "hsl(var(--accent-tertiary))" : "hsl(var(--foreground))",
  } as CSSProperties;
  return (
    <input
      {...rest}
      type="range"
      min={min}
      max={max}
      value={value}
      onChange={(e) => onValue(e.target.valueAsNumber)}
      style={style}
      className={`block h-11 w-full min-w-0 cursor-pointer touch-pan-y appearance-none rounded bg-transparent outline-none
        focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-[hsl(var(--accent-tertiary))]
        disabled:cursor-default disabled:opacity-40 lg:h-6
        [&::-webkit-slider-runnable-track]:h-[2px] [&::-webkit-slider-runnable-track]:rounded-full [&::-webkit-slider-runnable-track]:[background:var(--track)]
        [&::-webkit-slider-thumb]:-mt-[6px] [&::-webkit-slider-thumb]:h-[14px] [&::-webkit-slider-thumb]:w-[14px] [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:[background:var(--thumb)]
        [&::-moz-range-track]:h-[2px] [&::-moz-range-track]:rounded-full [&::-moz-range-track]:[background:var(--track)]
        [&::-moz-range-thumb]:h-[14px] [&::-moz-range-thumb]:w-[14px] [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:[background:var(--thumb)]
        ${className}`}
    />
  );
}
