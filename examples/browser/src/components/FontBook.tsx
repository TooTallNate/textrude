import { useState } from 'react';
import { BookOpen, Pencil, Trash2, Upload, X } from 'lucide-react';
import type { UploadedFont } from '../fonts';
import { FontPreview, type FontSample } from './FontPreview';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from './ui/alert-dialog';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from './ui/dialog';
import { Input } from './ui/input';
import { Empty, EmptyDescription } from './ui/empty';
import { Tooltip, TooltipContent, TooltipTrigger } from './ui/tooltip';

interface Props {
  fonts: UploadedFont[];
  inUse: ReadonlySet<string>;
  sample: FontSample;
  warning?: string;
  onUpload: () => void;
  onSelect: (id: string) => void;
  onRename: (font: UploadedFont) => void;
  onRemove: (id: string) => void;
}

export function FontBook({ fonts, inUse, sample, warning, onUpload, onSelect, onRename, onRemove }: Props) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<string>();
  const [name, setName] = useState('');
  return (
    <Dialog open={open} onOpenChange={(next) => { setOpen(next); if (!next) setEditing(undefined); }}>
      <DialogTrigger
        title="Font Book"
        aria-label="Font Book"
        render={<Button variant="outline" size="icon" />}
      >
        <BookOpen />
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Font Book</DialogTitle>
          <DialogDescription>
            {warning ?? 'Saved in this browser only. Renaming changes the display name, not the filename used in configs.'}
          </DialogDescription>
        </DialogHeader>
        <ul className="max-h-[55dvh] divide-y overflow-y-auto border-y">
          {!fonts.length && <li><Empty><EmptyDescription>No uploaded fonts yet.</EmptyDescription></Empty></li>}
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
                  <Input
                    autoFocus
                    aria-label="Font name"
                    value={name}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => setName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        e.preventDefault();
                        e.stopPropagation();
                        setEditing(undefined);
                      }
                    }}
                  />
                  <Button type="submit" disabled={!name.trim()}>Save</Button>
                  <Button type="button" variant="ghost" size="icon" aria-label="Cancel rename" onClick={() => setEditing(undefined)}><X /></Button>
                </form>
              ) : (
                <>
                  <Button
                    variant="ghost" className="h-auto min-w-0 flex-1 justify-start py-1 text-left"
                    aria-label={`Use ${font.name}`}
                    onClick={() => { onSelect(font.id); setOpen(false); setEditing(undefined); }}
                  >
                    <span className="w-full min-w-0">
                      <FontPreview {...sample} source={{ key: `upload:${font.id}`, data: font.data }} />
                      <span className="block truncate text-sm">{font.name}</span>
                      <span className="block truncate text-xs text-muted-foreground">{font.fileName}</span>
                    </span>
                  </Button>
                  <Button variant="ghost" size="icon" title="Rename" aria-label={`Rename ${font.name}`} onClick={() => { setEditing(font.id); setName(font.name); }}>
                    <Pencil />
                  </Button>
                  {inUse.has(font.id) ? (
                    <Tooltip>
                      <TooltipTrigger render={<span tabIndex={0} className="cursor-not-allowed" />}>
                        <Button disabled variant="ghost" size="icon" aria-label={`Remove ${font.name}`}><Trash2 /></Button>
                      </TooltipTrigger>
                      <TooltipContent role="tooltip">This font is in use. Choose another font for each text that uses it before removing it.</TooltipContent>
                    </Tooltip>
                  ) : (
                    <AlertDialog>
                      <AlertDialogTrigger render={<Button variant="ghost" size="icon" />} title="Remove" aria-label={`Remove ${font.name}`}>
                        <Trash2 />
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>Remove “{font.name}” from Font Book?</AlertDialogTitle>
                          <AlertDialogDescription>To use it again, you’ll need to upload the font file.</AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancel</AlertDialogCancel>
                          <AlertDialogAction variant="destructive" onClick={() => onRemove(font.id)}>Remove</AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  )}
                </>
              )}
            </li>
          ))}
        </ul>
        <Button variant="secondary" onClick={onUpload}>
          <Upload data-icon="inline-start" /> Upload fonts
        </Button>
      </DialogContent>
    </Dialog>
  );
}
