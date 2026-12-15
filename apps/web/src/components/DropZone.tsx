import { useRef, useState, type DragEvent } from 'react';
import { Icon, type IconName } from '@/components/Icon';

/** Zona para arrastrar y soltar archivos o elegirlos desde el equipo. */
export function DropZone({ accept, hint, title, icon = 'upload', busy, onFiles }: {
  accept: string; hint: string; title: string; icon?: IconName; busy?: boolean; onFiles: (files: File[]) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const depth = useRef(0);

  function drop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    depth.current = 0; setOver(false);
    const files = Array.from(event.dataTransfer.files);
    if (files.length) onFiles(files);
  }

  return <div className={`dropzone${over ? ' over' : ''}${busy ? ' busy' : ''}`}
    onDragEnter={event => { event.preventDefault(); depth.current += 1; setOver(true); }}
    onDragOver={event => event.preventDefault()}
    onDragLeave={() => { depth.current -= 1; if (depth.current <= 0) setOver(false); }}
    onDrop={drop}>
    <span className="dropzone-icon" aria-hidden="true"><Icon name={busy ? 'refresh' : icon} size={22} className={busy ? 'spin' : undefined} /></span>
    <div>
      <strong>{busy ? 'Guardando archivos…' : over ? 'Suelta para subir' : title}</strong>
      <p>{hint}</p>
    </div>
    <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => input.current?.click()}><Icon name="plus" size={14} />Elegir archivos</button>
    <input ref={input} type="file" accept={accept} multiple hidden onChange={event => {
      const files = Array.from(event.target.files ?? []);
      event.target.value = '';
      if (files.length) onFiles(files);
    }} />
  </div>;
}
