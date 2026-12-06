import { randomUUID } from 'node:crypto';
import type { Note, PublicUser } from '@dt/shared';
import { getDb } from '../db';

interface Row {
  id: string; entity_type: Note['entityType']; entity_id: string; author_id: string; author_name: string; text: string; created_at: string;
}

const toNote = (r: Row): Note => ({
  id: r.id, entityType: r.entity_type, entityId: r.entity_id, authorId: r.author_id, authorName: r.author_name, text: r.text, createdAt: r.created_at,
});

export function addNote(entityType: Note['entityType'], entityId: string, user: PublicUser, text: string): Note {
  const note: Note = { id: randomUUID(), entityType, entityId, authorId: user.id, authorName: user.name, text, createdAt: new Date().toISOString() };
  getDb().prepare('INSERT INTO notes (id, entity_type, entity_id, author_id, author_name, text, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(note.id, entityType, entityId, user.id, user.name, text, note.createdAt);
  return note;
}

export function listNotes(entityType: Note['entityType'], entityId: string): Note[] {
  return (getDb().prepare('SELECT * FROM notes WHERE entity_type = ? AND entity_id = ? ORDER BY created_at').all(entityType, entityId) as unknown as Row[]).map(toNote);
}
