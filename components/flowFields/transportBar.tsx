/** Under the canvas: play and pause, volume, the seed, sharing and fullscreen. */
import { Download, Link as LinkIcon, LoaderCircle, Maximize, Minimize, Pause, Play, Volume2, VolumeX } from "lucide-react";
import { forwardRef, ReactNode } from "react";
import { FOCUS } from "./controlPanel";
import { RangeInput } from "./rangeInput";
import type { FlowFieldsState } from "./useFlowFields";

const PLAY_LABEL = {
  idle: "Play with sound", loading: "Stop loading the music", playing: "Pause", paused: "Play", error: "Try the sound again",
} as const;

const BUTTON = `flex h-11 shrink-0 items-center justify-center gap-2 rounded text-[hsl(var(--foreground))] transition-colors hover:bg-[hsl(var(--surface-elevated))] disabled:opacity-50 ${FOCUS}`;

interface TransportProps extends Pick<FlowFieldsState,
  "piece" | "soundState" | "togglePlay" | "volume" | "setVolume" | "muted" | "toggleMuted" | "reducedMotion" | "drawing" | "setDrawing"> {
  full: boolean;
  toggleFull: () => void;
  copyLink: () => void;
  saveImage: () => void;
  saving: boolean;
}

function IconButton({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} disabled={disabled} className={`${BUTTON} w-11`}>
      {children}
    </button>
  );
}

export const TransportBar = forwardRef<HTMLButtonElement, TransportProps>(function TransportBar(props, playButton) {
  const { piece, soundState, volume, muted } = props;
  const silent = soundState === "idle" || soundState === "error";
  const label = PLAY_LABEL[soundState];
  return (
    <div className="flex flex-wrap items-center gap-x-1 px-2 py-1.5">
      <button ref={playButton} type="button" aria-label={label} title={label} onClick={props.togglePlay} disabled={!piece} className={`${BUTTON} w-11`}>
        {soundState === "loading" ? <LoaderCircle size={18} aria-hidden className="motion-safe:animate-spin" />
          : soundState === "playing" ? <Pause size={18} aria-hidden /> : <Play size={18} aria-hidden />}
      </button>
      <IconButton label={muted ? "Unmute" : "Mute"} onClick={props.toggleMuted}>
        {muted || volume === 0 ? <VolumeX size={18} aria-hidden /> : <Volume2 size={18} aria-hidden />}
      </IconButton>
      <RangeInput
        aria-label="Volume"
        aria-valuetext={muted ? "Muted" : `${Math.round(volume * 100)}%`}
        min={0} max={1} step={0.01}
        value={muted ? 0 : volume}
        onValue={props.setVolume}
        className="mr-2 max-w-[8rem] flex-1 lg:h-11 lg:max-w-[6rem]"
      />
      {props.reducedMotion && silent && (
        <button type="button" onClick={() => props.setDrawing(!props.drawing)} className={`${BUTTON} px-3 text-sm`}>
          {props.drawing ? "Stop drawing" : "Draw it"}
        </button>
      )}
      <p className="order-last ml-2 mr-auto basis-[6.5rem] whitespace-nowrap font-mono text-xs text-[hsl(var(--text-secondary))] sm:order-none">
        seed <span className="text-[hsl(var(--foreground))]">{piece ? piece.seed : "–"}</span>
      </p>
      {/* On a phone this fills the rest of the first row, so the next buttons start the second. */}
      <span className="order-last flex sm:order-none">
        <button type="button" onClick={props.copyLink} disabled={!piece} className={`${BUTTON} px-3 text-sm`}>
          <LinkIcon size={16} aria-hidden /> Copy link
        </button>
        <button type="button" onClick={props.saveImage} disabled={!piece || props.saving} className={`${BUTTON} px-3 text-sm`}>
          <Download size={16} aria-hidden /> Save image
        </button>
      </span>
      <span className="ml-auto sm:ml-0">
        <IconButton label={props.full ? "Leave fullscreen" : "Fullscreen"} onClick={props.toggleFull}>
          {props.full ? <Minimize size={18} aria-hidden /> : <Maximize size={18} aria-hidden />}
        </IconButton>
      </span>
    </div>
  );
});
