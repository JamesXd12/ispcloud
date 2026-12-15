/**
 * Reglas y acciones de archivos del expediente del cliente.
 * Guarda el contenido en `fileStorage` y los metadatos en el repositorio;
 * para un servidor real solo cambia `fileStorage` (y el repositorio por una API).
 */
import { useEffect, useState } from 'react';
import type { IconName } from '@/components/Icon';
import { fileStorage } from '@/lib/fileStorage';
import { nowIsoMinutes } from '@/lib/format';
import { deleteAttachmentRecord, newId, saveAttachment } from '@/lib/repository';
import type { AttachmentKind, CustomerAttachment } from '@/types';

const MB = 1024 * 1024;

export const attachmentRules: Record<AttachmentKind, { extensions: string[]; maxBytes: number; hint: string }> = {
  foto: { extensions: ['jpg', 'jpeg', 'png', 'webp'], maxBytes: 10 * MB, hint: 'JPG, PNG o WEBP · hasta 10 MB' },
  documento: {
    extensions: ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'odt', 'ods', 'txt', 'csv', 'rtf', 'xml', 'kml', 'kmz', 'zip', 'rar', '7z', 'jpg', 'jpeg', 'png', 'webp'],
    maxBytes: 25 * MB,
    hint: 'PDF, Word, Excel, TXT, ZIP, RAR, imágenes y más · hasta 25 MB',
  },
};

export const extensionOf = (name: string) => name.includes('.') ? name.split('.').pop()!.toLowerCase() : '';

/** Devuelve el motivo de rechazo o null si el archivo es válido. */
export function validateFile(file: File, kind: AttachmentKind): string | null {
  const rule = attachmentRules[kind];
  const extension = extensionOf(file.name);
  if (!rule.extensions.includes(extension)) return `${file.name}: formato no permitido${extension ? ` (.${extension})` : ''}.`;
  if (file.size === 0) return `${file.name}: el archivo está vacío.`;
  if (file.size > rule.maxBytes) return `${file.name}: pesa ${formatBytes(file.size)}, el máximo es ${formatBytes(rule.maxBytes)}.`;
  return null;
}

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < MB) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / MB).toFixed(1)} MB`;
}

/** Icono y tono según el formato, para la lista de documentos. */
export function fileVisual(name: string): { icon: IconName; tone: string } {
  const extension = extensionOf(name);
  if (extension === 'pdf') return { icon: 'fileText', tone: 'bad' };
  if (['doc', 'docx', 'odt', 'rtf', 'txt'].includes(extension)) return { icon: 'fileText', tone: 'info' };
  if (['xls', 'xlsx', 'ods', 'csv'].includes(extension)) return { icon: 'sheet', tone: 'ok' };
  if (['zip', 'rar', '7z'].includes(extension)) return { icon: 'archive', tone: 'warn' };
  if (['jpg', 'jpeg', 'png', 'webp'].includes(extension)) return { icon: 'image', tone: 'info' };
  return { icon: 'file', tone: 'neutral' };
}

/**
 * Valida y guarda varios archivos para un cliente.
 * Devuelve cuántos se guardaron y los mensajes de los rechazados.
 */
export async function addAttachments(customerId: string, kind: AttachmentKind, files: File[]) {
  const errors: string[] = [];
  let saved = 0;
  for (const file of files) {
    const error = validateFile(file, kind);
    if (error) { errors.push(error); continue; }
    const id = newId(kind === 'foto' ? 'foto' : 'doc');
    const storageKey = `${customerId}/${id}`;
    try {
      await fileStorage.put(storageKey, file);
      const label = kind === 'foto' ? 'Fotografía agregada' : 'Documento agregado';
      saveAttachment({
        id, customerId, kind, name: file.name, mimeType: file.type || 'application/octet-stream', size: file.size,
        createdAt: nowIsoMinutes(), storageKey,
      }, `${label}: ${file.name}`);
      saved += 1;
    } catch {
      errors.push(`${file.name}: el navegador no permitió guardarlo (¿sin espacio?).`);
    }
  }
  return { saved, errors };
}

export async function removeAttachment(attachment: CustomerAttachment) {
  deleteAttachmentRecord(attachment);
  await fileStorage.remove(attachment.storageKey).catch(() => undefined);
}

export async function downloadAttachment(attachment: CustomerAttachment) {
  const blob = await fileStorage.get(attachment.storageKey);
  if (!blob) throw new Error('missing');
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url; link.download = attachment.name;
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** URL temporal para mostrar un archivo guardado (se libera al desmontar). `undefined` = cargando, `null` = no existe. */
export function useFileUrl(storageKey: string | undefined) {
  const [url, setUrl] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    if (!storageKey) { setUrl(null); return; }
    let objectUrl: string | null = null;
    let active = true;
    setUrl(undefined);
    fileStorage.get(storageKey).then(blob => {
      if (!active) return;
      objectUrl = blob ? URL.createObjectURL(blob) : null;
      setUrl(objectUrl);
    }).catch(() => active && setUrl(null));
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [storageKey]);
  return url;
}
