export type Attendance = "attend" | "tentative" | "information";
export type TimetableException = {
  title?: string;
  notes?: string;
  attendance?: Attendance;
  originalDate: string;
  date: string;
  time: string;
  minutes: number;
  location: string;
  cancelled: boolean;
};
export type TimetableEvent = {
  // Optional in legacy fixtures; validated writes and database defaults supply these.
  title?: string;
  notes?: string;
  timezone?: "Europe/Berlin";
  attendance?: Attendance;
  id: string;
  moduleId: string;
  kind: "Vorlesung" | "Übung";
  date: string;
  time: string;
  minutes: number;
  location: string;
  intervalWeeks: 0 | 1 | 2;
  until: string | null;
  exceptions: TimetableException[];
};
export type TimetableBlock = {
  notes?: string;
  attendance?: Attendance;
  blocksPlanning?: boolean;
  cancelled?: boolean;
  id: string;
  sourceId: string;
  originalDate: string;
  moduleId: string;
  title: string;
  kind: "Vorlesung" | "Übung" | "Lernzeit";
  start: string;
  end: string;
  location: string;
  done: boolean;
};
