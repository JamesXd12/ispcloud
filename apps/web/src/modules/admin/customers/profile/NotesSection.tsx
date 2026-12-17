import { useState, type FormEvent } from 'react';
import { Icon } from '@/components/Icon';
import { ConfirmDialog } from '@/components/overlays';
import { notify } from '@/components/Toast';
import { Badge, EmptyState } from '@/components/ui';
import { formatDateTime, nowIsoMinutes } from '@/lib/format';
import { noteCategory } from '@/lib/labels';
import { deleteCustomerNote, getCurrentUserName, newId, saveCustomerNote } from '@/lib/repository';
import { useAppData } from '@/lib/useAppData';
import type { CustomerNote, NoteCategory } from '@/types';

const categories = Object.keys(noteCategory) as NoteCategory[];

/** "Información adicional": descripciones, observaciones y notas del cliente. */
export function NotesSection({ customerId }: { customerId: string }) {
  const notes = useAppData().customerNotes.filter(note => note.customerId === customerId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const [filter, setFilter] = useState<'todas' | NoteCategory>('todas');
  const [editing, setEditing] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<CustomerNote | null>(null);
  const visible = filter === 'todas' ? notes : notes.filter(note => note.category === filter);

  return <div className="notes-layout">
    <NoteComposer key="new" customerId={customerId} />

    {notes.length > 0 && <div className="chip-row" role="group" aria-label="Filtrar notas">
      <button className={`chip${filter === 'todas' ? ' active' : ''}`} onClick={() => setFilter('todas')}>Todas <span>{notes.length}</span></button>
      {categories.map(category => {
        const count = notes.filter(note => note.category === category).length;
        return count > 0 && <button key={category} className={`chip${filter === category ? ' active' : ''}`} onClick={() => setFilter(category)}>
          {noteCategory[category].label} <span>{count}</span></button>;
      })}
    </div>}

    {notes.length === 0 ? <EmptyState icon="note" title="Sin información adicional" text="Registra detalles de la instalación, observaciones administrativas o notas técnicas de este cliente." /> :
      <ul className="note-list">
        {visible.map(note => editing === note.id
          ? <li key={note.id} className="note-card editing"><NoteComposer customerId={customerId} note={note} onDone={() => setEditing(null)} /></li>
          : <li key={note.id} className="note-card">
            <header>
              <Badge tone={noteCategory[note.category].tone}>{noteCategory[note.category].label}</Badge>
              <div className="row-buttons">
                <button data-write className="btn btn-ghost btn-icon btn-sm" onClick={() => setEditing(note.id)} aria-label="Editar nota"><Icon name="edit" size={15} /></button>
                <button data-write className="btn btn-ghost btn-icon btn-sm danger-text" onClick={() => setToDelete(note)} aria-label="Eliminar nota"><Icon name="trash" size={15} /></button>
              </div>
            </header>
            <p>{note.text}</p>
            <footer>Registrada el {formatDateTime(note.createdAt)} · {note.author}{note.updatedAt && ` · editada el ${formatDateTime(note.updatedAt)}`}</footer>
          </li>)}
      </ul>}

    {toDelete && <ConfirmDialog title="Eliminar nota" text="La nota se eliminará del expediente del cliente. Esta acción no se puede deshacer."
      onConfirm={() => { deleteCustomerNote(toDelete); notify('Nota eliminada'); }} onClose={() => setToDelete(null)} />}
  </div>;
}

/** Formulario para crear (sin `note`) o editar una nota. */
function NoteComposer({ customerId, note, onDone }: { customerId: string; note?: CustomerNote; onDone?: () => void }) {
  const [category, setCategory] = useState<NoteCategory>(note?.category ?? 'general');
  const [text, setText] = useState(note?.text ?? '');

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!text.trim()) return;
    const now = nowIsoMinutes();
    saveCustomerNote(note
      ? { ...note, category, text: text.trim(), updatedAt: now }
      : { id: newId('note'), customerId, category, text: text.trim(), createdAt: now, author: getCurrentUserName() });
    notify(note ? 'Nota actualizada' : 'Nota agregada');
    setText('');
    onDone?.();
  }

  return <form data-write className={`note-composer${note ? ' inline' : ''}`} onSubmit={submit}>
    <div className="note-types" role="radiogroup" aria-label="Tipo de nota">
      {categories.map(item => <button type="button" role="radio" aria-checked={category === item} key={item}
        className={`note-type${category === item ? ` active tone-${noteCategory[item].tone}` : ''}`} onClick={() => setCategory(item)}>
        <Icon name={noteCategory[item].icon} size={14} />{noteCategory[item].label}
      </button>)}
    </div>
    <textarea value={text} onChange={event => setText(event.target.value)} rows={note ? 4 : 3} autoFocus={Boolean(note)}
      placeholder="Ej. ONU instalada en la sala, caja NAP-03 puerto 5. El cliente prefiere visitas por la tarde." aria-label="Texto de la nota"
      onKeyDown={event => { if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) event.currentTarget.form?.requestSubmit(); }} />
    <div className="note-composer-footer">
      <span className="muted small">Ctrl + Enter para guardar</span>
      {note && <button type="button" className="btn btn-ghost btn-sm" onClick={onDone}>Cancelar</button>}
      <button className="btn btn-primary btn-sm" disabled={!text.trim()}><Icon name={note ? 'check' : 'plus'} size={14} />{note ? 'Guardar cambios' : 'Agregar nota'}</button>
    </div>
  </form>;
}
