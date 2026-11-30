import { useState } from 'react';
import { CircleHelp, Plus, Trash2, X } from 'lucide-react';
import type { Building, ClaimantInput, EconomicCrop, EconomicTree } from '../engine/contract';
import { engine } from '../state/engine';
import { blank, useStore } from '../state/store';
import { Button, Field, Menu, NumberInput, Select, TextInput } from './kit';
import { BUILDING_TYPE, CEILING, CONDITION, CROP, FLOOR, LAND_USE, MATURITY, number, OPENINGS, ROOF, TREE, UNIT, WALL } from './labels';

type Patch = (patch: Partial<ClaimantInput>) => void;

const positive = (n: number) => Number.isFinite(n) && n > 0;
const wholePositive = (n: number) => positive(n) && Number.isInteger(n);
const buildingOk = (b: Building) =>
  positive(b.floorAreaSqm) && [b.buildingType, b.wall, b.roof, b.ceiling, b.floor, b.openings, b.condition].every(Boolean);
const treeOk = (t: EconomicTree) => wholePositive(t.count) && Boolean(t.species && t.maturity);
const cropQuantityOk = (c: EconomicCrop) => (c.unit === 'STANDS' ? wholePositive(c.quantity) : positive(c.quantity));
const cropOk = (c: EconomicCrop) => cropQuantityOk(c) && Boolean(c.crop && c.unit && c.maturity);

function replace<T extends { id: string }>(rows: T[], id: string, patch: Partial<T>): T[] {
  return rows.map((r) => (r.id === id ? { ...r, ...patch } : r));
}

function Beacons({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const [draft, setDraft] = useState('');
  const add = () => {
    const next = draft.split(/[,;]/).map((s) => s.trim()).filter((s) => s && !value.includes(s));
    if (next.length > 0) onChange([...value, ...next]);
    setDraft('');
  };
  return (
    <div>
      <span className="mb-1 block text-xs font-medium text-slate-600">Beacon IDs</span>
      <div className="flex flex-wrap gap-1.5 rounded-lg border border-slate-300 bg-white p-1.5">
        {value.map((b) => (
          <span key={b} className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-2 py-0.5 text-sm text-amber-950">
            {b}
            <button type="button" aria-label={`Remove beacon ${b}`} onClick={() => onChange(value.filter((x) => x !== b))}>
              <X className="size-3.5" aria-hidden />
            </button>
          </span>
        ))}
        <input
          aria-label="Add a beacon ID"
          className="min-w-28 flex-1 px-1 py-0.5 text-sm"
          placeholder="e.g. SC/4412, then Enter"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={add}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ',') {
              e.preventDefault();
              add();
            }
          }}
        />
      </div>
    </div>
  );
}

function LandTab({ c, patch }: { c: ClaimantInput; patch: Patch }) {
  const area = c.landAreaSqm ?? 0;
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <Field label="Claimant name (required)" error={c.name.trim() ? undefined : 'Enter a name, or this claimant is left out.'}>
          <TextInput value={c.name} invalid={!c.name.trim()} onChange={(name) => patch({ name })} placeholder="e.g. Chief Emeka Okafor" />
        </Field>
      </div>
      <Field label="Phone">
        <TextInput value={c.phone ?? ''} inputMode="tel" onChange={(phone) => patch({ phone })} />
      </Field>
      <Field label="Family / community">
        <TextInput value={c.familyOrCommunity ?? ''} onChange={(familyOrCommunity) => patch({ familyOrCommunity })} />
      </Field>
      <Field label="Plot number">
        <TextInput value={c.plotNumber ?? ''} onChange={(plotNumber) => patch({ plotNumber })} />
      </Field>
      <Field label="GPS coordinates">
        <TextInput value={c.gps ?? ''} onChange={(gps) => patch({ gps })} placeholder="6.45123, 7.39456" />
      </Field>
      <div className="sm:col-span-2">
        <Beacons key={c.id} value={c.beaconIds} onChange={(beaconIds) => patch({ beaconIds })} />
      </div>
      <Field
        label="Land area (sqm)"
        error={area < 0 ? 'Enter a number above 0.' : undefined}
        hint={area > 0 ? `${number(area / 10_000)} hectares` : 'Needed for the density check'}
      >
        <NumberInput value={area} invalid={area < 0} onChange={(v) => patch({ landAreaSqm: v === 0 ? undefined : v })} />
      </Field>
      <Field label="Land use">
        <Select value={c.landUse} options={LAND_USE} required={false} onChange={(v) => patch({ landUse: v || undefined })} />
      </Field>
      <div className="sm:col-span-2">
        <Field label="Title / tenure note">
          <TextInput value={c.titleOrTenureNote ?? ''} onChange={(titleOrTenureNote) => patch({ titleOrTenureNote })} />
        </Field>
      </div>
    </div>
  );
}

function BuildingsTab({ c, patch }: { c: ClaimantInput; patch: Patch }) {
  const set = (id: string, p: Partial<Building>) => patch({ buildings: replace(c.buildings, id, p) });
  const add = () =>
    patch({
      buildings: [
        ...c.buildings,
        {
          id: crypto.randomUUID(), buildingType: blank(), floorAreaSqm: 0, wall: blank(), roof: blank(), ceiling: blank(), floor: blank(), openings: blank(), condition: blank(),
        },
      ],
    });
  return (
    <div className="space-y-3">
      {c.buildings.length === 0 && <p className="text-sm text-slate-500">No buildings recorded for this claimant.</p>}
      {c.buildings.map((b, i) => (
        <fieldset key={b.id} className="rounded-lg border border-slate-200 p-3">
          <legend className="px-1 text-sm font-medium text-slate-700">Building {i + 1}</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Type"><Select value={b.buildingType} options={BUILDING_TYPE} onChange={(v) => set(b.id, { buildingType: v })} /></Field>
            <Field label="Floor area (sqm)" error={positive(b.floorAreaSqm) ? undefined : 'Enter a number above 0.'}>
              <NumberInput value={b.floorAreaSqm} invalid={!positive(b.floorAreaSqm)} onChange={(v) => set(b.id, { floorAreaSqm: v })} />
            </Field>
            <Field label="Wall"><Select value={b.wall} options={WALL} onChange={(v) => set(b.id, { wall: v })} /></Field>
            <Field label="Roof"><Select value={b.roof} options={ROOF} onChange={(v) => set(b.id, { roof: v })} /></Field>
            <Field label="Ceiling"><Select value={b.ceiling} options={CEILING} onChange={(v) => set(b.id, { ceiling: v })} /></Field>
            <Field label="Floor"><Select value={b.floor} options={FLOOR} onChange={(v) => set(b.id, { floor: v })} /></Field>
            <Field label="Doors & windows"><Select value={b.openings} options={OPENINGS} onChange={(v) => set(b.id, { openings: v })} /></Field>
            <Field label="Condition"><Select value={b.condition} options={CONDITION} onChange={(v) => set(b.id, { condition: v })} /></Field>
          </div>
          <div className="mt-2 flex items-center justify-between">
            <span className="text-xs text-rose-700">{buildingOk(b) ? '' : 'Complete every spec, or this building is not valued.'}</span>
            <Button tone="danger" icon={<Trash2 className="size-4" aria-hidden />} onClick={() => patch({ buildings: c.buildings.filter((x) => x.id !== b.id) })}>
              Remove building {i + 1}
            </Button>
          </div>
        </fieldset>
      ))}
      <Button icon={<Plus className="size-4" aria-hidden />} onClick={add}>Add building</Button>
    </div>
  );
}

const ROW = 'grid grid-cols-2 items-end gap-2 rounded-lg border border-slate-200 p-3';

function PlantsTab({ c, patch }: { c: ClaimantInput; patch: Patch }) {
  const setTree = (id: string, p: Partial<EconomicTree>) => patch({ trees: replace(c.trees, id, p) });
  const setCrop = (id: string, p: Partial<EconomicCrop>) => patch({ crops: replace(c.crops, id, p) });
  return (
    <div className="space-y-5">
      <section aria-label="Economic trees" className="space-y-2">
        <h3 className="text-sm font-semibold text-slate-800">Economic trees</h3>
        {c.trees.map((t, i) => (
          <div key={t.id} className={ROW}>
            <Field label="Species"><Select value={t.species} options={TREE} onChange={(v) => setTree(t.id, { species: v })} /></Field>
            <Field label="Stands"><NumberInput whole value={t.count} invalid={!wholePositive(t.count)} onChange={(v) => setTree(t.id, { count: v })} /></Field>
            <Field label="Maturity"><Select value={t.maturity} options={MATURITY} onChange={(v) => setTree(t.id, { maturity: v })} /></Field>
            <Button tone="danger" aria-label={`Remove tree row ${i + 1}`} icon={<Trash2 className="size-4" aria-hidden />} onClick={() => patch({ trees: c.trees.filter((x) => x.id !== t.id) })}>Remove</Button>
          </div>
        ))}
        <Button icon={<Plus className="size-4" aria-hidden />} onClick={() => patch({ trees: [...c.trees, { id: crypto.randomUUID(), species: blank(), count: 0, maturity: blank() }] })}>Add trees</Button>
      </section>
      <section aria-label="Economic crops" className="space-y-2">
        <h3 className="text-sm font-semibold text-slate-800">Economic crops</h3>
        {c.crops.map((k, i) => (
          <div key={k.id} className={ROW}>
            <Field label="Crop"><Select value={k.crop} options={CROP} onChange={(v) => setCrop(k.id, { crop: v })} /></Field>
            <Field label="Quantity"><NumberInput value={k.quantity} invalid={!cropQuantityOk(k)} onChange={(v) => setCrop(k.id, { quantity: v })} /></Field>
            <Field label="Unit"><Select value={k.unit} options={UNIT} onChange={(v) => setCrop(k.id, { unit: v })} /></Field>
            <Field label="Maturity"><Select value={k.maturity} options={MATURITY} onChange={(v) => setCrop(k.id, { maturity: v })} /></Field>
            <Button tone="danger" className="col-span-2" aria-label={`Remove crop row ${i + 1}`} icon={<Trash2 className="size-4" aria-hidden />} onClick={() => patch({ crops: c.crops.filter((x) => x.id !== k.id) })}>Remove</Button>
          </div>
        ))}
        <Button icon={<Plus className="size-4" aria-hidden />} onClick={() => patch({ crops: [...c.crops, { id: crypto.randomUUID(), crop: blank(), quantity: 0, unit: blank(), maturity: blank() }] })}>Add crops</Button>
      </section>
    </div>
  );
}

function NotesTab({ c, patch }: { c: ClaimantInput; patch: Patch }) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs text-slate-600">Don’t repeat items already in the other tabs: both are counted.</span>
        <Menu className="inline-flex items-center gap-1 px-2 py-1 text-sm font-medium text-teal-800" label={<><CircleHelp className="size-4" aria-hidden /> Notepad tips</>}>
          <p className="mb-2 font-medium">Lines like these are read without any AI:</p>
          <ul className="w-72 max-w-full space-y-1 text-slate-700">
            {engine.getShorthandTips().map((t) => <li key={t} className="rounded bg-slate-50 px-2 py-1">{t}</li>)}
          </ul>
        </Menu>
      </div>
      <textarea
        aria-label="Shorthand notes"
        rows={9}
        className="w-full rounded-lg border border-slate-300 p-2.5 text-sm"
        placeholder="45 mature oil palm, 20 immature cocoa; 0.5ha mature cassava"
        value={c.notes}
        onChange={(e) => patch({ notes: e.target.value })}
      />
    </div>
  );
}

const TABS = [
  ['land', 'Land & claimant'],
  ['buildings', 'Buildings & specs'],
  ['plants', 'Trees & crops'],
  ['notes', 'Shorthand notes'],
] as const;
type Tab = (typeof TABS)[number][0];

function problems(c: ClaimantInput, tab: Tab): number {
  if (tab === 'land') return Number(!c.name.trim()) + Number((c.landAreaSqm ?? 0) < 0);
  if (tab === 'buildings') return c.buildings.filter((b) => !buildingOk(b)).length;
  if (tab === 'plants') return c.trees.filter((t) => !treeOk(t)).length + c.crops.filter((k) => !cropOk(k)).length;
  return 0;
}

export function FieldForm() {
  const claimants = useStore((s) => s.claimants);
  const active = useStore((s) => s.active);
  const setActive = useStore((s) => s.setActive);
  const update = useStore((s) => s.updateClaimant);
  const add = useStore((s) => s.addClaimant);
  const remove = useStore((s) => s.removeClaimant);
  const loadSite = useStore((s) => s.loadSampleSite);
  const [tab, setTab] = useState<Tab>('land');
  const c = claimants.find((x) => x.id === active) ?? claimants[0];
  const patch: Patch = (p) => update(c.id, p);
  const hasData = claimants.some((x) => x.name.trim() || x.notes.trim() || x.buildings.length + x.trees.length + x.crops.length > 0);
  const body = { land: LandTab, buildings: BuildingsTab, plants: PlantsTab, notes: NotesTab }[tab];
  const Body = body;
  return (
    <div className="space-y-4">
      <Button
        className="w-full"
        onClick={() => {
          if (!hasData || window.confirm('Replace the current form with the sample site?')) loadSite();
        }}
      >
        Load sample site (6 claimants)
      </Button>
      <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Claimants">
        {claimants.map((x, i) => (
          <button
            key={x.id}
            type="button"
            aria-pressed={x.id === c.id}
            onClick={() => setActive(x.id)}
            className={`shrink-0 rounded-lg border px-3 py-1.5 text-left text-sm ${x.id === c.id ? 'border-teal-700 bg-teal-50 text-teal-950' : 'border-slate-200 text-slate-700 hover:bg-slate-50'}`}
          >
            <span className="block font-medium">Claimant {i + 1}</span>
            <span className="block max-w-32 truncate text-xs">{x.name || 'No name yet'}</span>
          </button>
        ))}
        <Button className="shrink-0" icon={<Plus className="size-4" aria-hidden />} onClick={() => { add(); setTab('land'); }}>Add claimant</Button>
      </div>
      <div className="sm:hidden">
        <Field label="Section">
          <select className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm" value={tab} onChange={(e) => setTab(e.target.value as Tab)}>
            {TABS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </select>
        </Field>
      </div>
      <div className="hidden flex-wrap gap-1 border-b border-slate-200 sm:flex" role="group" aria-label="Sections">
        {TABS.map(([k, label]) => {
          const n = problems(c, k);
          return (
            <button
              key={k}
              type="button"
              aria-pressed={tab === k}
              onClick={() => setTab(k)}
              className={`-mb-px border-b-2 px-2 py-2 text-sm ${tab === k ? 'border-teal-700 font-medium text-teal-800' : 'border-transparent text-slate-600 hover:text-slate-900'}`}
            >
              {label}
              {n > 0 && <span className="ml-1 rounded-full bg-rose-100 px-1.5 text-xs text-rose-800" aria-label={`${n} to complete`}>{n}</span>}
            </button>
          );
        })}
      </div>
      <Body c={c} patch={patch} />
      <Button
        tone="danger"
        icon={<Trash2 className="size-4" aria-hidden />}
        onClick={() => {
          if (window.confirm(`Remove ${c.name || 'this claimant'}?`)) remove(c.id);
        }}
      >
        Remove this claimant
      </Button>
    </div>
  );
}
