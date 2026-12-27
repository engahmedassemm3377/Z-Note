import type { Note } from '../types';

export const BIRTHDAY_NOTE_ID = 'note_zidan_birthday';

export function createBirthdayGiftNote(now = new Date().toISOString()): Note {
  return {
    id: BIRTHDAY_NOTE_ID,
    title: 'Happy Birthday, Zidan!',
    content:
      "Happy birthday, my man!\n\nThis notebook is a gift just for you. I hope you're always happy, that we stay close friends, stay in touch, and keep supporting each other through everything ahead.\n\nWishing you an amazing year filled with great ideas, success, and joy.\n\n**Ahmed Assem**",
    isChecklist: false,
    checklistItems: [],
    color: 'seafoam',
    labels: ['Personal'],
    isPinned: true,
    isArchived: false,
    isTrashed: false,
    textSize: 'md',
    attachments: [],
    createdAt: now,
    updatedAt: now,
    syncStatus: 'local',
  };
}
