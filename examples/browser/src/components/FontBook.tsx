import { useRef, useState } from 'react';
import { BookOpen, Check, Pencil, Trash2, Upload, X } from 'lucide-react';
import type { UploadedFont } from '../fonts';

interface Props {
  fonts: UploadedFont[];
  selected?: string;
  warning?: string;
  onUpload: () => void;
  onSelect: (id: string) => void;
  onRename: (font: UploadedFont) => void;
  onRemove: (id: string) => void;
}

const icon = 'grid size-8 shrink-0 cursor-pointer place-items-center rounded-md text-zinc-400 hover:bg-zinc-800 hover:text-white';

export function FontBook({ fonts, selected, warning, onUpload, onSelect, onRename, onRemove }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [editing, setEditing] = useState<string>();
  const [name, setName] = useState('');
  return (
    <>
      <button
        type="button"
        title="Font Book"
        aria-label="Font Book"
        onClick={() => dialog.current?.showModal()}
        className={`${icon} border border-zinc-700 bg-zinc-900`}
      >
        <BookOpen className="size-4" />
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="font-book-title"
        onClose={() => setEditing(undefined)}
        className="m-auto w-[min(28rem,92vw)] rounded-xl border border-zinc-700 bg-zinc-950 text-zinc-100 shadow-xl backdrop:bg-black/60"
      >
        <div className="flex items-center justify-between px-4 pt-3">
          <h2 id="font-book-title" className="flex items-center gap-2 font-semibold">
            <BookOpen className="size-4 text-sky-400" /> Font Book
          </h2>
          <button className={icon} aria-label="Close Font Book" onClick={() => dialog.current?.close()}><X className="size-4" /></button>
        </div>
        <p className="px-4 pt-1 pb-4 text-xs text-zinc-400">
          {warning ?? 'Saved in this browser only. Renaming changes the display name, not the filename used in configs.'}
        </p>
        <ul className="max-h-[55dvh] divide-y divide-zinc-800 overflow-y-auto border-y border-zinc-800">
          {!fonts.length && <li className="p-6 text-center text-sm text-zinc-400">No uploaded fonts yet.</li>}
          {fonts.map((font) => (
            <li key={font.id} className="flex items-center gap-1 px-3 py-2">
              {editing === font.id ? (
                <form
                  className="flex min-w-0 flex-1 items-center gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!name.trim()) return;
                    onRename({ ...font, name: name.trim() });
                    setEditing(undefined);
                  }}
                >
                  <input
                    autoFocus
                    aria-label="Font name"
                    className="h-9 min-w-0 flex-1 rounded-md border border-zinc-700 bg-zinc-900 px-2 text-sm"
                    value={name}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => setName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        e.preventDefault();
                        setEditing(undefined);
                      }
                    }}
                  />
                  <button disabled={!name.trim()} className="cursor-pointer text-sm text-sky-400 disabled:opacity-40">Save</button>
                  <button type="button" className={icon} aria-label="Cancel rename" onClick={() => setEditing(undefined)}><X className="size-4" /></button>
                </form>
              ) : (
                <>
                  <button
                    className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-md p-1 text-left hover:bg-zinc-900"
                    aria-pressed={selected === font.id}
                    onClick={() => { onSelect(font.id); dialog.current?.close(); }}
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-sm">{font.name}</span>
                      <span className="block truncate text-xs text-zinc-500">{font.fileName}</span>
                    </span>
                    {selected === font.id && <Check className="size-4 shrink-0 text-sky-400" />}
                  </button>
                  <button className={icon} title="Rename" aria-label={`Rename ${font.name}`} onClick={() => { setEditing(font.id); setName(font.name); }}>
                    <Pencil className="size-4" />
                  </button>
                  <button className={icon} title="Remove" aria-label={`Remove ${font.name}`} onClick={() => {
                    if (confirm(`Remove “${font.name}” from Font Book? Text using this font will switch to the default font.`)) onRemove(font.id);
                  }}>
                    <Trash2 className="size-4" />
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
        <div className="p-3">
          <button onClick={onUpload} className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-md bg-zinc-800 p-2 text-sm hover:bg-zinc-700">
            <Upload className="size-4" /> Upload fonts
          </button>
        </div>
      </dialog>
    </>
  );
}
