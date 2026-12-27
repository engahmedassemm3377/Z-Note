import { useCallback, useMemo, useState, type Dispatch, type SetStateAction } from 'react';
import type { AppView, Note } from '../types';
import { putMeta, putNotesBulk } from '../lib/db';

interface UseLabelStoreOptions {
  notes: Note[];
  setNotes: Dispatch<SetStateAction<Note[]>>;
  activeView: AppView;
  setActiveView: Dispatch<SetStateAction<AppView>>;
}

interface LabelStore {
  customLabels: string[];
  setCustomLabels: Dispatch<SetStateAction<string[]>>;
  allLabels: string[];
  handleAddLabel: (name: string) => void;
  handleRenameLabel: (oldName: string, newName: string) => Promise<void>;
  handleDeleteLabel: (name: string) => Promise<void>;
}

// Keep label metadata updates with note-label rewrites so those two persisted views stay in sync.
export function useLabelStore({
  notes,
  setNotes,
  activeView,
  setActiveView,
}: UseLabelStoreOptions): LabelStore {
  const [customLabels, setCustomLabels] = useState<string[]>([]);
  const allLabels = useMemo(() => {
    const labelNames = new Set<string>(customLabels);
    for (const note of notes) {
      if (!note.isTrashed) note.labels.forEach((label) => labelNames.add(label));
    }
    return Array.from(labelNames).sort((left, right) => left.localeCompare(right));
  }, [notes, customLabels]);

  const saveCustomLabels = useCallback(async (nextLabels: string[]) => {
    setCustomLabels(nextLabels);
    await putMeta('custom_labels', nextLabels);
  }, []);

  const handleAddLabel = useCallback((name: string) => {
    if (!allLabels.includes(name)) void saveCustomLabels([...customLabels, name]);
  }, [allLabels, customLabels, saveCustomLabels]);

  const handleRenameLabel = useCallback(async (oldName: string, newName: string) => {
    const nextLabels = customLabels.map((label) => label === oldName ? newName : label);
    if (!nextLabels.includes(newName)) nextLabels.push(newName);
    await saveCustomLabels(nextLabels);

    const updatedNotes = notes.map((note) => note.labels.includes(oldName)
      ? {
          ...note,
          labels: Array.from(new Set(note.labels.map((label) => label === oldName ? newName : label))),
          updatedAt: new Date().toISOString(),
        }
      : note);
    setNotes(updatedNotes);
    await putNotesBulk(updatedNotes.filter((note) => note.labels.includes(newName)));
    if (activeView === `label:${oldName}`) setActiveView(`label:${newName}`);
  }, [activeView, customLabels, notes, saveCustomLabels, setActiveView, setNotes]);

  const handleDeleteLabel = useCallback(async (name: string) => {
    await saveCustomLabels(customLabels.filter((label) => label !== name));
    const affectedIds = new Set(notes.filter((note) => note.labels.includes(name)).map((note) => note.id));
    const updatedNotes = notes.map((note) => note.labels.includes(name)
      ? {
          ...note,
          labels: note.labels.filter((label) => label !== name),
          updatedAt: new Date().toISOString(),
        }
      : note);
    setNotes(updatedNotes);
    if (affectedIds.size > 0) {
      await putNotesBulk(updatedNotes.filter((note) => affectedIds.has(note.id)));
    }
    if (activeView === `label:${name}`) setActiveView('notes');
  }, [activeView, customLabels, notes, saveCustomLabels, setActiveView, setNotes]);

  return {
    customLabels,
    setCustomLabels,
    allLabels,
    handleAddLabel,
    handleRenameLabel,
    handleDeleteLabel,
  };
}
