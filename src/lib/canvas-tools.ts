/**
 * What the assistant may do with Canvas: four reads, nothing else. None takes an address or any text to send; the
 * only argument is an optional course number. The server makes the requests (server/canvas.ts), always as GETs.
 */
import { Type } from '@google/genai';
import type { CanvasRead } from '../../server/canvas';

export interface CanvasTool {
  name: string;
  read: CanvasRead;
  description: string;
  parameters: object;
}

const NONE = { type: Type.OBJECT, properties: {} };

export const CANVAS_TOOLS: CanvasTool[] = [
  {
    name: 'canvas_courses',
    read: 'courses',
    description: "Reads the user's current Canvas courses and their current grade in each. Read only.",
    parameters: NONE
  },
  {
    name: 'canvas_due',
    read: 'due',
    description:
      "Reads what is due on Canvas in the next two weeks (assignments, quizzes, discussions), with due dates and whether each is submitted. Pass a course number (from canvas_courses) for one course's upcoming assignments. Read only.",
    parameters: {
      type: Type.OBJECT,
      properties: { course: { type: Type.STRING, description: 'Optional: a course number from canvas_courses.' } }
    }
  },
  {
    name: 'canvas_missing',
    read: 'missing',
    description: "Reads the user's missing (overdue, not submitted) Canvas work. Read only.",
    parameters: NONE
  },
  {
    name: 'canvas_announcements',
    read: 'announcements',
    description: "Reads the last two weeks of announcements from the user's Canvas courses. Read only.",
    parameters: NONE
  }
];

export const CANVAS_INSTRUCTION = `CANVAS (READ ONLY):
The user's school Canvas is connected for reading only. Use "canvas_due" for
homework and due dates, "canvas_missing" for missing work, "canvas_courses" for
courses and grades, "canvas_announcements" for announcements. You can never
submit, turn in, upload, post, reply, comment, edit or mark anything on Canvas,
and you must not try another way (the browser cannot open Canvas). If asked to,
say you can only read Canvas and they will need to do that part themselves.
Give dates in plain words ("Tuesday at 11:59 PM").`;
