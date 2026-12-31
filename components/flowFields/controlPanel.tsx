/** The controls beside the canvas. Drawn from CONTROLS, so a new setting shows up here by itself. */
import { ChevronDown, Lock, LockOpen } from "lucide-react";
import { CONTROLS, ChoiceControl, Control, RangeControl, SettingKey, Settings } from "../../lib/flow-fields/settings";
import { RangeInput } from "./rangeInput";
import type { FlowFieldsState } from "./useFlowFields";

export const FOCUS =
  "outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[hsl(var(--accent-tertiary))]";

/** Up to this many options are shown side by side, more become a menu. */
const MAX_CHIPS = 4;

const GROUPS = [
  { group: "visual", title: "Visuals" },
  { group: "sound", title: "Sound" },
] as const;

function showNumber(control: RangeControl, value: number): string {
  if (control.show === "percent") return `${Math.round(value * 100)}%`;
  return control.show === "bpm" ? `${value} bpm` : String(value);
}

type PanelProps = Pick<FlowFieldsState,
  "piece" | "chosen" | "choose" | "release" | "changes" | "generate" | "surprise" | "glow" | "setGlow">;

interface RowProps {
  control: Control;
  /** Undefined until the first piece is there. */
  value: Settings[SettingKey] | undefined;
  kept: boolean;
  choose: PanelProps["choose"];
  release: PanelProps["release"];
}

function ControlRow({ control, value, kept, choose, release }: RowProps) {
  const id = `flow-${control.key}`;
  const waiting = value === undefined;
  const isRange = control.kind === "range";
  const chips = control.kind === "choice" && control.options.length <= MAX_CHIPS;
  const valueColor = kept ? "text-[hsl(var(--accent-tertiary))]" : "text-[hsl(var(--text-secondary))]";

  return (
    <div className="py-1 lg:py-1.5" title={control.hint}>
      <div className="flex min-h-[44px] items-center gap-2 lg:min-h-[24px]">
        {chips ? (
          <span id={`${id}-label`} className="flex-1 text-sm text-[hsl(var(--foreground))]">{control.label}</span>
        ) : (
          <label htmlFor={id} className="flex flex-1 items-center self-stretch text-sm text-[hsl(var(--foreground))]">{control.label}</label>
        )}
        <span id={`${id}-hint`} className="sr-only">{control.hint}</span>
        {isRange && (
          <output htmlFor={id} className={`font-mono text-xs tabular-nums ${valueColor}`}>
            {waiting ? "–" : showNumber(control, value as number)}
          </output>
        )}
        {control.kind === "toggle" && (
          <input
            id={id}
            type="checkbox"
            role="switch"
            aria-describedby={`${id}-hint`}
            disabled={waiting}
            checked={value === true}
            onChange={(e) => choose(control.key, e.target.checked)}
            className={`relative h-5 w-9 shrink-0 cursor-pointer appearance-none rounded-full border border-[hsl(var(--text-secondary)/0.5)] bg-transparent transition-colors
              before:absolute before:left-[3px] before:top-[3px] before:h-3 before:w-3 before:rounded-full before:bg-[hsl(var(--text-secondary))] before:transition-transform
              after:absolute after:-inset-3 after:content-[''] checked:before:translate-x-4 ${kept
                ? "checked:border-[hsl(var(--accent-tertiary))] checked:before:bg-[hsl(var(--accent-tertiary))]"
                : "checked:border-[hsl(var(--foreground))] checked:before:bg-[hsl(var(--foreground))]"} ${FOCUS}`}
          />
        )}
        {control.kind === "choice" && !chips && (
          <ChoiceMenu {...{ control, id, value, kept, choose }} />
        )}
        <button
          type="button"
          aria-pressed={kept}
          aria-label={`Keep ${control.label}`}
          title={kept ? "Kept when you generate. Click to let it roll again." : "Rolled by chance. Click to keep this value."}
          disabled={waiting}
          onClick={() => (kept ? release(control.key) : choose(control.key, value))}
          className={`-mr-3 flex h-11 w-11 shrink-0 items-center justify-center rounded transition-colors lg:-mr-1 lg:h-6 lg:w-6 ${FOCUS} ${kept
            ? "text-[hsl(var(--accent-tertiary))]"
            : "text-[hsl(var(--text-secondary)/0.55)] hover:text-[hsl(var(--foreground))]"}`}
        >
          {kept ? <Lock size={13} aria-hidden /> : <LockOpen size={13} aria-hidden />}
        </button>
      </div>
      {isRange && (
        <RangeInput
          id={id}
          aria-describedby={`${id}-hint`}
          aria-valuetext={waiting ? undefined : showNumber(control, value as number)}
          disabled={waiting}
          min={control.min}
          max={control.max}
          step={control.step}
          value={waiting ? control.min : (value as number)}
          onValue={(next) => choose(control.key, next)}
          marked={kept}
          className="-mt-2 lg:mt-0"
        />
      )}
      {chips && <ChoiceChips {...{ control: control as ChoiceControl, id, value, kept, choose }} />}
    </div>
  );
}

type ChoiceProps = Pick<RowProps, "value" | "kept" | "choose"> & { control: ChoiceControl; id: string };

function ChoiceChips({ control, id, value, kept, choose }: ChoiceProps) {
  return (
    <div role="radiogroup" aria-labelledby={`${id}-label`} aria-describedby={`${id}-hint`} className="mb-1 mt-1 flex flex-wrap gap-1.5">
      {control.options.map((option) => (
        <label key={option.value} className="relative cursor-pointer">
          <input
            type="radio"
            name={id}
            disabled={value === undefined}
            checked={option.value === value}
            onChange={() => choose(control.key, option.value)}
            className="peer absolute inset-0 h-full w-full cursor-pointer appearance-none rounded"
          />
          <span
            className={`pointer-events-none flex h-11 items-center rounded border border-[hsl(var(--border))] px-3 text-[13px] text-[hsl(var(--text-secondary))] transition-colors lg:h-7 lg:px-2.5 lg:text-xs
              peer-hover:text-[hsl(var(--foreground))]
              peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[hsl(var(--accent-tertiary))]
              ${kept
                ? "peer-checked:border-[hsl(var(--accent-tertiary))] peer-checked:text-[hsl(var(--accent-tertiary))]"
                : "peer-checked:border-[hsl(var(--text-secondary))] peer-checked:text-[hsl(var(--foreground))]"}`}
          >
            {option.label}
          </span>
        </label>
      ))}
    </div>
  );
}

function ChoiceMenu({ control, id, value, kept, choose }: ChoiceProps) {
  return (
    <span className="relative">
      <select
        id={id}
        aria-describedby={`${id}-hint`}
        disabled={value === undefined}
        value={value === undefined ? undefined : String(value)}
        onChange={(e) => choose(control.key, control.options.find((o) => String(o.value) === e.target.value)?.value)}
        className={`h-11 cursor-pointer appearance-none rounded border bg-[hsl(var(--surface))] pl-3 pr-8 font-mono text-base lg:h-7 lg:text-xs ${FOCUS} ${kept
          ? "border-[hsl(var(--accent-tertiary))] text-[hsl(var(--accent-tertiary))]"
          : "border-[hsl(var(--border))] text-[hsl(var(--text-secondary))]"}`}
      >
        {control.options.map((o) => <option key={o.value} value={String(o.value)}>{o.label}</option>)}
      </select>
      <ChevronDown size={14} aria-hidden className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[hsl(var(--text-secondary))]" />
    </span>
  );
}

export function ControlPanel({ piece, chosen, choose, release, changes, generate, surprise, glow, setGlow }: PanelProps) {
  const rows = (group: Control["group"], advanced: boolean) =>
    CONTROLS.filter((c) => c.group === group && c.advanced === advanced).map((control) => (
      <ControlRow
        key={control.key}
        control={control}
        value={chosen[control.key] ?? piece?.settings[control.key]}
        kept={control.key in chosen}
        choose={choose}
        release={release}
      />
    ));

  // Below lg the panel's box dissolves, so the Generate bar can stick to the
  // bottom of the screen for as long as the canvas or the controls are in view.
  return (
    <aside aria-label="Controls" className="contents lg:absolute lg:inset-0 lg:flex lg:flex-col">
      <div className="min-h-0 flex-1 px-4 py-2 md:grid md:grid-cols-2 md:gap-x-10 md:px-6 lg:block lg:overflow-y-auto lg:overscroll-contain lg:px-5 lg:[scrollbar-color:hsl(var(--border))_transparent] lg:[scrollbar-width:thin]">
        {GROUPS.map(({ group, title }) => {
          const kept = CONTROLS.filter((c) => c.group === group && c.advanced && c.key in chosen).length;
          return (
            <section key={group} aria-labelledby={`flow-group-${group}`} className="py-3">
              <h2
                id={`flow-group-${group}`}
                className="mb-1 text-xs uppercase text-[hsl(var(--text-secondary))]"
                style={{ fontFamily: '"JetBrains Mono", monospace', fontWeight: 400, letterSpacing: "0.1em" }}
              >
                {title}
              </h2>
              {rows(group, false)}
              {group === "visual" && (
                <div className="py-1 lg:py-1.5" title="A soft light on particles while their note plays. Acts at once.">
                  <div className="flex min-h-[44px] items-center gap-2 lg:min-h-[24px]">
                    <label htmlFor="flow-glow" className="flex-1 text-sm text-[hsl(var(--foreground))]">
                      Glow <span className="ml-1 text-xs text-[hsl(var(--text-secondary))]">acts at once</span>
                    </label>
                    <output htmlFor="flow-glow" className="font-mono text-xs tabular-nums text-[hsl(var(--text-secondary))]">
                      {glow === 0 ? "Off" : `${Math.round(glow * 100)}%`}
                    </output>
                  </div>
                  <RangeInput id="flow-glow" min={0} max={1} step={0.01} value={glow} onValue={setGlow} aria-valuetext={glow === 0 ? "Off" : `${Math.round(glow * 100)}%`} className="-mt-2 lg:mt-0" />
                </div>
              )}
              <details className="group mt-1 border-t border-[hsl(var(--border))]">
                <summary className={`flex min-h-[44px] cursor-pointer list-none items-center gap-2 rounded text-sm text-[hsl(var(--text-secondary))] transition-colors hover:text-[hsl(var(--foreground))] lg:min-h-[36px] [&::-webkit-details-marker]:hidden ${FOCUS}`}>
                  <span className="flex-1">
                    Advanced
                    <span className="sr-only"> {title.toLowerCase()}</span>
                    {kept > 0 && <span className="ml-2 font-mono text-xs text-[hsl(var(--accent-tertiary))]">{kept} kept</span>}
                  </span>
                  <ChevronDown size={14} aria-hidden className="transition-transform group-open:rotate-180" />
                </summary>
                {rows(group, true)}
              </details>
            </section>
          );
        })}
      </div>

      <div className="sticky bottom-0 z-20 border-t border-[hsl(var(--border))] bg-[hsl(var(--surface))] px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:rounded-b-lg md:px-6 lg:static lg:rounded-bl-none lg:px-5 lg:pb-4 lg:pt-3">
        <p aria-live="polite" className={`mb-2 font-mono text-xs leading-5 text-[hsl(var(--text-secondary))] ${changes === 0 ? "max-lg:sr-only" : ""}`}>
          {changes === 0 ? "Locked controls keep their value" : `${changes} ${changes === 1 ? "change" : "changes"}, press Generate`}
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={generate}
            disabled={!piece}
            className={`h-11 flex-1 rounded bg-[hsl(var(--accent-tertiary))] text-sm font-semibold text-[hsl(var(--background))] transition-opacity hover:opacity-90 disabled:opacity-50 ${FOCUS}`}
          >
            Generate
          </button>
          <button
            type="button"
            onClick={surprise}
            disabled={!piece}
            title="Unlock every control and roll everything"
            className={`h-11 rounded border border-[hsl(var(--border))] px-4 text-sm text-[hsl(var(--foreground))] transition-colors hover:border-[hsl(var(--text-secondary))] disabled:opacity-50 ${FOCUS}`}
          >
            Surprise me
          </button>
        </div>
      </div>
    </aside>
  );
}
