import { useEffect, useState, type FormEvent } from 'react';
import { DropZone } from '@/components/DropZone';
import { Icon } from '@/components/Icon';
import { ConfirmDialog, Modal } from '@/components/overlays';
import { notify } from '@/components/Toast';
import { EmptyState } from '@/components/ui';
import { addAttachments, attachmentRules, downloadAttachment, extensionOf, fileVisual, formatBytes, removeAttachment, useFileUrl } from '@/lib/attachments';
import { formatDateTime } from '@/lib/format';
import { saveAttachment } from '@/lib/repository';
import { useAppData } from '@/lib/useAppData';
import type { AttachmentKind, CustomerAttachment } from '@/types';

/** Archivos de un tipo para un cliente, del más reciente al más antiguo. */
function useCustomerFiles(customerId: string, kind: AttachmentKind) {
  return useAppData().attachments.filter(item => item.customerId === customerId && item.kind === kind).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Sube archivos mostrando el estado y avisando de los rechazados. */
function useUploader(customerId: string, kind: AttachmentKind) {
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  async function upload(files: File[]) {
    setBusy(true); setErrors([]);
    const result = await addAttachments(customerId, kind, files);
    setBusy(false); setErrors(result.errors);
    if (result.saved) notify(`${result.saved} ${kind === 'foto' ? (result.saved === 1 ? 'fotografía agregada' : 'fotografías agregadas') : (result.saved === 1 ? 'archivo agregado' : 'archivos agregados')}`);
    else if (result.errors.length) notify('No se pudo agregar ningún archivo', 'bad');
  }
  return { busy, errors, upload, clearErrors: () => setErrors([]) };
}

function UploadErrors({ errors, onClose }: { errors: string[]; onClose: () => void }) {
  if (!errors.length) return null;
  return <div className="upload-errors" role="alert">
    <Icon name="alert" size={16} />
    <ul>{errors.map(error => <li key={error}>{error}</li>)}</ul>
    <button className="btn btn-ghost btn-icon btn-sm" onClick={onClose} aria-label="Cerrar avisos"><Icon name="x" size={14} /></button>
  </div>;
}

function DescriptionDialog({ attachment, onClose }: { attachment: CustomerAttachment; onClose: () => void }) {
  const [description, setDescription] = useState(attachment.description ?? '');
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    saveAttachment({ ...attachment, description: description.trim() || undefined });
    notify('Descripción guardada');
    onClose();
  }
  return <Modal title="Descripción" subtitle={attachment.name} onClose={onClose} size="sm">
    <form className="record-form" onSubmit={submit}>
      <label>¿Qué muestra o contiene?<textarea rows={3} value={description} onChange={event => setDescription(event.target.value)}
        placeholder={attachment.kind === 'foto' ? 'Ej. Fachada del domicilio, ONU instalada en la sala' : 'Ej. Contrato firmado, copia de cédula'} /></label>
      <footer className="form-footer">
        <button type="button" className="btn btn-ghost" onClick={onClose}>Cancelar</button>
        <button className="btn btn-primary">Guardar</button>
      </footer>
    </form>
  </Modal>;
}

async function download(attachment: CustomerAttachment) {
  try { await downloadAttachment(attachment); }
  catch { notify('El archivo ya no está disponible en este navegador', 'bad'); }
}

// ---------------------------------------------------------------- Fotografías

export function PhotosSection({ customerId }: { customerId: string }) {
  const photos = useCustomerFiles(customerId, 'foto');
  const uploader = useUploader(customerId, 'foto');
  const [viewing, setViewing] = useState<number | null>(null);
  const [describing, setDescribing] = useState<CustomerAttachment | null>(null);
  const [toDelete, setToDelete] = useState<CustomerAttachment | null>(null);
  const rule = attachmentRules.foto;

  return <div className="stack">
    {import.meta.env.PROD && <p className="muted small">Los archivos se guardan solo en este navegador hasta habilitar el almacenamiento R2.</p>}
    <div data-write><DropZone title="Arrastra fotografías aquí" hint={rule.hint} icon="image" accept={rule.extensions.map(ext => `.${ext}`).join(',')} busy={uploader.busy} onFiles={uploader.upload} /></div>
    <UploadErrors errors={uploader.errors} onClose={uploader.clearErrors} />

    {photos.length === 0 ? <EmptyState icon="image" title="Sin fotografías" text="Sube la fachada del domicilio, la ONU o el router instalado y la evidencia de los trabajos técnicos." /> : <>
      <p className="files-count">{photos.length} {photos.length === 1 ? 'fotografía' : 'fotografías'} · {formatBytes(photos.reduce((sum, item) => sum + item.size, 0))}</p>
      <ul className="photo-grid">
        {photos.map((photo, index) => <li key={photo.id} className="photo-card">
          <button className="photo-thumb" onClick={() => setViewing(index)} aria-label={`Ver ${photo.description ?? photo.name}`}><Thumbnail attachment={photo} /></button>
          <div className="photo-info">
            {photo.description ? <p>{photo.description}</p> : <button data-write className="link-button add-description" onClick={() => setDescribing(photo)}><Icon name="plus" size={13} />Agregar descripción</button>}
            <small>{formatDateTime(photo.createdAt)}</small>
          </div>
          <div className="photo-actions">
            <button data-write className="btn btn-icon btn-sm photo-action" onClick={() => setDescribing(photo)} aria-label="Editar descripción"><Icon name="edit" size={14} /></button>
            <button data-write className="btn btn-icon btn-sm photo-action" onClick={() => setToDelete(photo)} aria-label="Eliminar fotografía"><Icon name="trash" size={14} /></button>
          </div>
        </li>)}
      </ul>
    </>}

    {viewing !== null && photos[viewing] && <Lightbox photos={photos} index={viewing} onIndex={setViewing} onClose={() => setViewing(null)}
      onDescribe={setDescribing} onDelete={setToDelete} />}
    {describing && <DescriptionDialog attachment={describing} onClose={() => setDescribing(null)} />}
    {toDelete && <ConfirmDialog title="Eliminar fotografía" text={<>Se eliminará <b>{toDelete.description ?? toDelete.name}</b> del expediente. Esta acción no se puede deshacer.</>}
      onConfirm={() => { setViewing(null); removeAttachment(toDelete); notify('Fotografía eliminada'); }} onClose={() => setToDelete(null)} />}
  </div>;
}

function Thumbnail({ attachment }: { attachment: CustomerAttachment }) {
  const url = useFileUrl(attachment.storageKey);
  if (url === undefined) return <span className="thumb-placeholder loading" />;
  if (url === null) return <span className="thumb-placeholder"><Icon name="image" size={22} /><small>No disponible</small></span>;
  return <img src={url} alt={attachment.description ?? attachment.name} loading="lazy" />;
}

/** Visor a pantalla completa con flechas del teclado para pasar fotos. */
function Lightbox({ photos, index, onIndex, onClose, onDescribe, onDelete }: {
  photos: CustomerAttachment[]; index: number; onIndex: (index: number) => void; onClose: () => void;
  onDescribe: (photo: CustomerAttachment) => void; onDelete: (photo: CustomerAttachment) => void;
}) {
  const photo = photos[index];
  const url = useFileUrl(photo.storageKey);
  const go = (step: number) => onIndex((index + step + photos.length) % photos.length);
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (document.querySelector('.modal-overlay')) return; // hay un diálogo encima
      if (event.key === 'Escape') onClose();
      if (event.key === 'ArrowRight') go(1);
      if (event.key === 'ArrowLeft') go(-1);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  return <div className="lightbox" role="dialog" aria-modal="true" aria-label="Visor de fotografías" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <header className="lightbox-bar">
      <div><strong>{photo.description ?? photo.name}</strong><span>{index + 1} de {photos.length} · {formatDateTime(photo.createdAt)} · {formatBytes(photo.size)}</span></div>
      <div className="lightbox-actions">
        <button data-write className="btn btn-icon lightbox-button" onClick={() => onDescribe(photo)} aria-label="Editar descripción"><Icon name="edit" size={17} /></button>
        <button className="btn btn-icon lightbox-button" onClick={() => download(photo)} aria-label="Descargar"><Icon name="download" size={17} /></button>
        <button data-write className="btn btn-icon lightbox-button" onClick={() => onDelete(photo)} aria-label="Eliminar"><Icon name="trash" size={17} /></button>
        <button className="btn btn-icon lightbox-button" onClick={onClose} aria-label="Cerrar visor" autoFocus><Icon name="x" size={18} /></button>
      </div>
    </header>
    <div className="lightbox-stage" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
      {url ? <img key={photo.id} src={url} alt={photo.description ?? photo.name} /> : <span className="muted">{url === null ? 'La imagen ya no está disponible en este navegador.' : 'Cargando…'}</span>}
      {photos.length > 1 && <>
        <button className="lightbox-nav prev" onClick={() => go(-1)} aria-label="Foto anterior"><Icon name="chevronLeft" size={22} /></button>
        <button className="lightbox-nav next" onClick={() => go(1)} aria-label="Foto siguiente"><Icon name="chevronRight" size={22} /></button>
      </>}
    </div>
  </div>;
}

// ---------------------------------------------------------------- Documentos

export function DocumentsSection({ customerId }: { customerId: string }) {
  const documents = useCustomerFiles(customerId, 'documento');
  const uploader = useUploader(customerId, 'documento');
  const [describing, setDescribing] = useState<CustomerAttachment | null>(null);
  const [toDelete, setToDelete] = useState<CustomerAttachment | null>(null);
  const rule = attachmentRules.documento;

  return <div className="stack">
    {import.meta.env.PROD && <p className="muted small">Los archivos se guardan solo en este navegador hasta habilitar el almacenamiento R2.</p>}
    <div data-write><DropZone title="Arrastra documentos aquí" hint={rule.hint} icon="upload" accept={rule.extensions.map(ext => `.${ext}`).join(',')} busy={uploader.busy} onFiles={uploader.upload} /></div>
    <UploadErrors errors={uploader.errors} onClose={uploader.clearErrors} />

    {documents.length === 0 ? <EmptyState icon="file" title="Sin documentos" text="Adjunta el contrato, la copia de cédula, planillas o cualquier archivo relacionado con este cliente." /> : <>
      <p className="files-count">{documents.length} {documents.length === 1 ? 'archivo' : 'archivos'} · {formatBytes(documents.reduce((sum, item) => sum + item.size, 0))}</p>
      <ul className="file-list">
        {documents.map(file => {
          const visual = fileVisual(file.name);
          return <li key={file.id} className="file-row">
            <span className={`file-icon tone-${visual.tone}`}><Icon name={visual.icon} size={20} /><b>{extensionOf(file.name) || '?'}</b></span>
            <div className="file-main">
              <button className="link-button strong file-name" onClick={() => download(file)} title={`Descargar ${file.name}`}>{file.name}</button>
              {file.description ? <p>{file.description}</p> : <button data-write className="link-button add-description" onClick={() => setDescribing(file)}><Icon name="plus" size={13} />Agregar descripción</button>}
            </div>
            <div className="file-meta"><span>{formatBytes(file.size)}</span><span>{formatDateTime(file.createdAt)}</span></div>
            <div className="row-buttons">
              <button className="btn btn-ghost btn-icon btn-sm" onClick={() => download(file)} aria-label={`Descargar ${file.name}`}><Icon name="download" size={15} /></button>
              <button data-write className="btn btn-ghost btn-icon btn-sm" onClick={() => setDescribing(file)} aria-label="Editar descripción"><Icon name="edit" size={15} /></button>
              <button data-write className="btn btn-ghost btn-icon btn-sm danger-text" onClick={() => setToDelete(file)} aria-label={`Eliminar ${file.name}`}><Icon name="trash" size={15} /></button>
            </div>
          </li>;
        })}
      </ul>
    </>}

    {describing && <DescriptionDialog attachment={describing} onClose={() => setDescribing(null)} />}
    {toDelete && <ConfirmDialog title="Eliminar archivo" text={<>Se eliminará <b>{toDelete.name}</b> del expediente. Esta acción no se puede deshacer.</>}
      onConfirm={() => { removeAttachment(toDelete); notify('Archivo eliminado'); }} onClose={() => setToDelete(null)} />}
  </div>;
}
