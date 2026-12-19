import { createContext, useContext, useEffect, useId, useState, type ReactNode } from 'react';
import { Eye, EyeOff, Info, Plus, TriangleAlert, X } from 'lucide-react';
import { HexColorPicker } from 'react-colorful';
import type { LogEvent } from 'textrude';
import { cn } from '../lib/utils';
import { Alert, AlertAction, AlertDescription } from './ui/alert';
import { Button } from './ui/button';
import { Field, FieldGroup, FieldLabel } from './ui/field';
import { Input } from './ui/input';
import { NativeSelect } from './ui/native-select';
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from './ui/popover';
import { Sidebar, SidebarGroup, SidebarGroupContent, useSidebar } from './ui/sidebar';
import { Slider as Range } from './ui/slider';
import { Switch as SwitchControl } from './ui/switch';
import { Toggle } from './ui/toggle';
import { ToggleGroup, ToggleGroupItem } from './ui/toggle-group';

export function EditorSidebar({ children }: { children: ReactNode }) {
  // On phones keep the preview visible above the controls while editing.
  const { isMobile } = useSidebar();
  return (
    <Sidebar collapsible={isMobile ? 'none' : 'offcanvas'} className="max-md:min-h-0 max-md:w-full max-md:flex-1" role="complementary" aria-label="Design settings">
      {children}
    </Sidebar>
  );
}

export function Section({ title, children, right }: { title: string; children: ReactNode; right?: ReactNode }) {
  return (
    <SidebarGroup className="gap-3 border-b p-4">
      <div className="flex min-h-6 items-center justify-between">
        <h2 className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">{title}</h2>
        {right}
      </div>
      <SidebarGroupContent>
        <FieldGroup className="gap-3">{children}</FieldGroup>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}

const LabelId = createContext<string | undefined>(undefined);

export function ViewButton({ title, onClick, children }: { title: string; onClick: () => void; children: ReactNode }) {
  return <Button variant="ghost" size="sm" title={title} onClick={onClick}>{children}</Button>;
}

export function PreviewNotice({ error, notes, onDismiss }: { error?: string | null; notes: LogEvent[]; onDismiss?: () => void }) {
  if (!error && !notes.length) return null;
  return (
    <Alert variant={error ? 'destructive' : 'default'} className="pointer-events-auto max-h-[25dvh] max-w-md overflow-y-auto">
      {error || notes.some((n) => n.level === 'warn') ? <TriangleAlert /> : <Info />}
      <AlertDescription>
        {error && <div>{error}</div>}
        {notes.map((n, i) => <div key={i}>{n.message}</div>)}
      </AlertDescription>
      {onDismiss && <AlertAction><Button variant="ghost" size="icon-xs" aria-label="Dismiss" onClick={onDismiss}><X /></Button></AlertAction>}
    </Alert>
  );
}

export function PartToggle({ title, visible, onToggle, children }: {
  title: string; visible: boolean; onToggle: () => void; children: ReactNode;
}) {
  return (
    <Toggle
      title={title} aria-label={title} pressed={visible} onPressedChange={onToggle}
      variant="outline" size="sm" className={cn('gap-1.5 px-1.5 backdrop-blur', !visible && 'opacity-50')}
    >
      {children}
      {visible ? <Eye data-icon="inline-end" /> : <EyeOff data-icon="inline-end" />}
    </Toggle>
  );
}

export function Row({ label, children, hint }: { label: ReactNode; children: ReactNode; hint?: string }) {
  const id = useId();
  return (
    <Field orientation="horizontal" aria-labelledby={id} className="min-h-8 justify-between">
      <FieldLabel id={id} title={hint}>{label}</FieldLabel>
      <LabelId.Provider value={id}>
        <div className="flex min-w-0 items-center justify-end gap-2">{children}</div>
      </LabelId.Provider>
    </Field>
  );
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return <SwitchControl checked={checked} onCheckedChange={onChange} aria-label={label} />;
}

/** Preserve partially typed numbers while only rendering valid values. */
export function NumberInput({
  value, onChange, min, max, step = 0.1, unit, placeholder, nullable, className,
}: {
  value: number | null;
  onChange: (v: number | null) => void;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  placeholder?: string;
  nullable?: boolean;
  className?: string;
}) {
  const [draft, setDraft] = useState(value == null ? '' : String(value));
  useEffect(() => {
    setDraft((v) => value == null ? '' : Number(v) === value && v !== '' ? v : String(value));
  }, [value]);
  return (
    <div className="relative shrink-0">
      <Input
        type="number"
        aria-labelledby={useContext(LabelId)}
        inputMode="decimal"
        value={draft}
        min={min}
        max={max}
        step={step}
        placeholder={placeholder}
        onChange={(e) => {
          setDraft(e.target.value);
          if (e.target.value === '') {
            if (nullable) onChange(null);
            return;
          }
          const n = Number(e.target.value);
          if (Number.isFinite(n) && (min == null || n >= min) && (max == null || n <= max)) onChange(n);
        }}
        onBlur={() => setDraft(value == null ? '' : String(value))}
        className={cn('w-20', unit && 'pr-8', className)}
      />
      {unit && <span className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-xs text-muted-foreground">{unit}</span>}
    </div>
  );
}

export function Slider({ value, onChange, min, max, step = 0.1, unit }: {
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  step?: number;
  unit?: string;
}) {
  return (
    <>
      <Range
        aria-labelledby={useContext(LabelId)}
        min={min}
        max={max}
        step={step}
        value={[Math.min(max, Math.max(min, value))]}
        onValueChange={(v) => onChange(Array.isArray(v) ? v[0] : v)}
        className="min-w-10 data-horizontal:w-28"
      />
      <NumberInput value={value} onChange={(v) => v != null && onChange(v)} min={min} step={step} unit={unit} />
    </>
  );
}

type ColorProps = { value: string; onChange: (v: string) => void; disabled?: boolean };

function HexInput({ value, onChange, disabled }: ColorProps) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  return (
    <Input
      aria-label="Hex color"
      value={draft}
      disabled={disabled}
      spellCheck={false}
      onChange={(e) => {
        const v = e.target.value.trim();
        setDraft(v);
        const hex = v.startsWith('#') ? v : `#${v}`;
        if (/^#[0-9a-f]{6}$/i.test(hex)) onChange(hex.toLowerCase());
      }}
      onBlur={() => setDraft(value)}
      className="w-24"
    />
  );
}

function Swatch({ value, onChange, disabled, index, numbered }: ColorProps & { index?: number; numbered?: boolean }) {
  const label = index == null ? 'Choose color' : `Choose ${numbered ? 'filament' : 'letter'} color ${index + 1}`;
  return (
    <Popover>
      <PopoverTrigger
        render={<Button variant="outline" size="icon" />}
        aria-label={label}
        title={value}
        disabled={disabled}
        style={{ background: value, color: luminance(value) > 0.5 ? '#000' : '#fff' }}
      >
        {numbered && index != null && index + 1}
      </PopoverTrigger>
      <PopoverContent className="w-fit max-w-[95vw]">
        <PopoverTitle className="sr-only">{label}</PopoverTitle>
        <HexColorPicker color={value} onChange={onChange} />
        <div className="flex items-center justify-between">
          <span className="text-muted-foreground">Hex</span>
          <HexInput value={value} onChange={onChange} />
        </div>
      </PopoverContent>
    </Popover>
  );
}

export function ColorInput(props: ColorProps) {
  return <><Swatch {...props} /><HexInput {...props} /></>;
}

export function Segmented<T extends string>({ value, options, onChange }: {
  value: T;
  options: { value: T; label: ReactNode; title?: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <ToggleGroup
      variant="outline" size="sm" spacing={0} value={[value]}
      aria-labelledby={useContext(LabelId)}
      onValueChange={([next]) => { if (next != null) onChange(next as T); }}
    >
      {options.map((o) => (
        <ToggleGroupItem key={o.value} value={o.value} title={o.title}>{o.label}</ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

export function ToggleButton({ pressed, onChange, title, children }: {
  pressed: boolean;
  onChange: (v: boolean) => void;
  title: string;
  children: ReactNode;
}) {
  return (
    <Toggle variant="outline" title={title} aria-label={title} pressed={pressed} onPressedChange={onChange}>
      {children}
    </Toggle>
  );
}

export function Select({ value, onChange, children, className }: { value: string; onChange: (v: string) => void; children: ReactNode; className?: string }) {
  return (
    <NativeSelect aria-labelledby={useContext(LabelId)} value={value} onChange={(e) => onChange(e.target.value)} className={cn('min-w-0', className)}>
      {children}
    </NativeSelect>
  );
}

/** An editable list of colors (e.g. filament slots). */
export function ColorList({ colors, onChange, numbered }: { colors: string[]; onChange: (v: string[]) => void; numbered?: boolean }) {
  return (
    <div className="flex flex-wrap gap-3">
      {colors.map((c, i) => (
        <div key={i} className="group relative">
          <Swatch value={c} index={i} numbered={numbered} onChange={(v) => onChange(colors.map((x, j) => j === i ? v : x))} />
          {colors.length > 1 && (
            <Button
              variant="secondary" size="icon-xs" aria-label={`Remove color ${i + 1}`}
              onClick={() => onChange(colors.filter((_, j) => j !== i))}
              className="absolute -top-2 -right-2 size-5 rounded-full pointer-fine:opacity-0 group-focus-within:opacity-100 group-hover:opacity-100"
            >
              <X />
            </Button>
          )}
        </div>
      ))}
      <Button variant="outline" size="icon" aria-label="Add color" onClick={() => onChange([...colors, colors[colors.length - 1] ?? '#ffffff'])}>
        <Plus />
      </Button>
    </div>
  );
}

export function luminance(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
}
