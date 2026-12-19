import { BUNDLED, CATEGORIES, bundledFile, canUseLocalFonts, fontUrl, type FontRef, type LocalFace, type UploadedFont } from '../fonts';
import { FontPreview, type FontSample, type SampleSource } from './FontPreview';
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from './ui/select';

interface Props {
  font: FontRef;
  sample: FontSample;
  uploads: UploadedFont[];
  localFonts: Map<string, LocalFace[]> | null;
  urls: string[];
  onSelect: (font: FontRef) => void;
  onUpload: () => void;
  onLocal: () => void;
}

interface Choice {
  font: FontRef;
  name: string;
  source: SampleSource;
}

const valueOf = (f: FontRef) =>
  f.kind === 'bundled' ? `bundled:${f.name}` : f.kind === 'local' ? `local:${f.family}` : f.kind === 'upload' ? `upload:${f.id}` : `url:${f.url}`;

function urlName(url: string) {
  const file = url.replace(/[?#].*$/, '').replace(/^.*\//, '');
  try {
    return decodeURIComponent(file).replace(/\.(ttf|otf|ttc|otc|woff2?|zip|fnt)$/i, '') || url;
  } catch {
    return file || url;
  }
}

export function FontSelect({ font, sample, uploads, localFonts, urls, onSelect, onUpload, onLocal }: Props) {
  const groups = new Map<string, Choice[]>();
  groups.set('Uploaded', uploads.map((u) => ({
    font: { kind: 'upload', id: u.id }, name: u.name, source: { key: `upload:${u.id}`, data: u.data },
  })));
  for (const category of CATEGORIES) {
    groups.set(category, BUNDLED.filter((b) => b.category === category).map((b) => ({
      font: { kind: 'bundled', name: b.name },
      name: b.name,
      source: { key: fontUrl(bundledFile(b, font.kind === 'bundled' && font.name === b.name ? font.style : undefined, false).file) },
    })));
  }
  groups.set('From a URL', urls.map((url) => ({ font: { kind: 'url', url }, name: urlName(url), source: { key: url } })));
  if (localFonts) {
    groups.set('Installed', [...localFonts.keys()].map((family) => ({ font: { kind: 'local', family }, name: family, source: { family } })));
  }
  const choices = new Map([...groups.values()].flat().map((choice) => [valueOf(choice.font), choice]));
  const value = valueOf(font);
  return (
    <Select value={value} onValueChange={(v) => {
      if (v === 'action:upload') return onUpload();
      if (v === 'action:local') return onLocal();
      const choice = v && choices.get(v);
      if (choice) onSelect(choice.font);
    }}>
      <SelectTrigger aria-label="Font" className="w-44 min-w-0">
        <SelectValue className="min-w-0"><span className="truncate">{choices.get(value)?.name}</span></SelectValue>
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false} className="max-h-[min(26rem,var(--available-height))] w-[min(19rem,90vw)]">
        {[...groups].map(([category, items]) => items.length > 0 && (
          <SelectGroup key={category}>
            <SelectLabel>{category}</SelectLabel>
            {items.map((item) => (
              <SelectItem key={valueOf(item.font)} value={valueOf(item.font)} label={item.name}>
                <span className="w-full min-w-0">
                  <span className="block truncate">{item.name}</span>
                  <FontPreview {...sample} source={item.source} />
                </span>
              </SelectItem>
            ))}
          </SelectGroup>
        ))}
        <SelectGroup>
          <SelectLabel>More fonts</SelectLabel>
          <SelectItem value="action:upload">Upload a font file…</SelectItem>
          {canUseLocalFonts && !localFonts && <SelectItem value="action:local">Use installed fonts…</SelectItem>}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}
